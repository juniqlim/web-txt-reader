import { test, expect } from '@playwright/test';
import { showBars } from './helper.js';

const book = Array.from({ length: 300 }, (_, i) => `${i}번째 문단입니다. `.repeat(8)).join('\n');

// Supabase의 로그인과 reader_sync를 흉내 낸다. 같은 사람이면 기기가 달라도 같은 기록을 본다.
const server = () => {
  const saved = new Map(); // `${사람}:${책}` → 기록
  const people = new Map([['phone-token', 'me'], ['mac-token', 'me'], ['renewed-token', 'me'], ['other-token', 'other']]);
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
  const handle = async (route) => {
    const request = route.request();
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    if (request.url().includes('/auth/v1/authorize')) return route.fulfill({ body: '구글 로그인' });
    if (request.url().includes('/auth/v1/token')) {
      const ok = request.postDataJSON().refresh_token === 'refresh';
      return route.fulfill({ status: ok ? 200 : 400, headers: cors, json: ok ? { access_token: 'renewed-token', refresh_token: 'refresh2', expires_in: 3600 } : {} });
    }
    const person = people.get((request.headers().authorization ?? '').replace('Bearer ', ''));
    if (!person) return route.fulfill({ status: 401, headers: cors, json: { message: 'JWT expired' } });
    const { book: id, letter, read_at: readAt } = request.postDataJSON();
    const key = `${person}:${id}`;
    const last = saved.get(key);
    if (letter !== undefined && (!last || readAt > last.latest_read_at)) saved.set(key, { latest_letter: letter, latest_read_at: readAt });
    return route.fulfill({ headers: cors, json: saved.has(key) ? [saved.get(key)] : [] });
  };
  return { saved, handle };
};

// 구글 로그인을 마치고 돌아온 주소로 연다.
const device = async (browser, remote, viewport, signedIn = 'phone-token') => {
  // 서비스 워커가 있으면 WebKit은 가로채기를 건너뛰고 실제 서버로 보낸다.
  const context = await browser.newContext({ viewport, serviceWorkers: 'block' });
  await context.route('https://zuvifgiiahbypxsvnzvg.supabase.co/**', remote.handle);
  const page = await context.newPage();
  await page.goto(signedIn ? `/#access_token=${signedIn}&refresh_token=refresh&expires_in=3600&token_type=bearer` : '/');
  await page.locator('#file').setInputFiles({ name: 'a.txt', mimeType: 'text/plain', buffer: Buffer.from(book) });
  await expect(page.locator('#jump')).toHaveValue('1');
  return page;
};

const goTo = async (page, number) => {
  await showBars(page);
  await page.locator('#jump').fill(String(number));
  await page.locator('#jump').press('Enter');
};

test('한 기기에서 읽은 자리를 다른 기기에서 이어 읽는다', async ({ browser }) => {
  const remote = server();
  const phone = await device(browser, remote, { width: 390, height: 664 });
  expect(new URL(phone.url()).hash).toBe(''); // 토큰을 주소에 남기지 않는다.
  await showBars(phone);
  await expect(phone.getByRole('button', { name: '로그아웃' })).toBeVisible();
  await goTo(phone, 9);
  await expect.poll(() => remote.saved.size, { timeout: 5000 }).toBe(1);
  const spot = Number(await phone.locator('#percent').inputValue());

  const mac = await device(browser, remote, { width: 1000, height: 700 }, 'mac-token');
  const resume = mac.getByRole('button', { name: /이어 읽/ });
  await expect(resume).toContainText(`${spot}%`);
  await resume.click();
  await expect(resume).toBeHidden();
  expect(Number(await mac.locator('#percent').inputValue())).toBeLessThanOrEqual(spot);
  await mac.keyboard.press('ArrowRight');
  expect(Number(await mac.locator('#percent').inputValue())).toBeGreaterThan(spot);

  // 맥에서 더 읽고 폰으로 돌아오면 폰이 이어 읽기를 권한다.
  await mac.keyboard.press('End');
  await expect.poll(() => remote.saved.values().next().value.latest_letter, { timeout: 5000 }).toBeGreaterThan(5000);
  await phone.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(phone.getByRole('button', { name: /이어 읽/ })).toBeVisible();
});

test('다른 사람의 기록은 권하지 않는다', async ({ browser }) => {
  const remote = server();
  const phone = await device(browser, remote, { width: 390, height: 664 });
  await goTo(phone, 9);
  await expect.poll(() => remote.saved.size, { timeout: 5000 }).toBe(1);
  const other = await device(browser, remote, { width: 390, height: 664 }, 'other-token');
  await other.waitForTimeout(500);
  await expect(other.getByRole('button', { name: /이어 읽/ })).toBeHidden();
});

test('이 기기에서 더 나중에 읽었거나 같은 쪽이면 권하지 않는다', async ({ browser }) => {
  const remote = server();
  const phone = await device(browser, remote, { width: 390, height: 664 });
  await goTo(phone, 3);
  await expect.poll(() => remote.saved.size, { timeout: 5000 }).toBe(1);
  await phone.reload();
  await expect(phone.locator('#jump')).toHaveValue('3');
  await phone.waitForTimeout(500);
  await expect(phone.getByRole('button', { name: /이어 읽/ })).toBeHidden();
});

test('로그인을 누르면 구글 로그인으로 가고 이 주소로 돌아오게 한다', async ({ browser }) => {
  const remote = server();
  const phone = await device(browser, remote, { width: 390, height: 664 }, null);
  const here = new URL('/', phone.url()).href;
  await showBars(phone);
  const leaving = phone.waitForRequest(/\/auth\/v1\/authorize/);
  await phone.getByRole('button', { name: '로그인' }).click();
  const url = new URL((await leaving).url());
  expect(url.searchParams.get('provider')).toBe('google');
  expect(url.searchParams.get('redirect_to')).toBe(here);
});

test('토큰이 만료되면 새로 받아 이어 보낸다', async ({ browser }) => {
  const remote = server();
  const phone = await device(browser, remote, { width: 390, height: 664 });
  await phone.evaluate(() => {
    localStorage.setItem('session', JSON.stringify({ accessToken: 'stale', refreshToken: 'refresh', expiresAt: 0 }));
  });
  await phone.reload();
  await goTo(phone, 5);
  await expect.poll(() => remote.saved.size, { timeout: 5000 }).toBe(1);
  expect(JSON.parse(await phone.evaluate(() => localStorage.getItem('session'))).accessToken).toBe('renewed-token');
});

test('로그인이 풀리면 알리고, 서버에 닿지 않아도 읽기는 그대로다', async ({ browser }) => {
  const remote = server();
  const phone = await device(browser, remote, { width: 390, height: 664 });
  await phone.evaluate(() => {
    localStorage.setItem('session', JSON.stringify({ accessToken: 'stale', refreshToken: 'revoked', expiresAt: 0 }));
  });
  await phone.reload();
  await expect(phone.locator('#notice')).toContainText('로그인이 풀렸어요');
  await phone.locator('#notice').click();
  await showBars(phone);
  await expect(phone.getByRole('button', { name: '로그인' })).toBeVisible();

  await phone.context().unroute('https://zuvifgiiahbypxsvnzvg.supabase.co/**');
  await phone.context().route('https://zuvifgiiahbypxsvnzvg.supabase.co/**', (route) => route.abort());
  await phone.evaluate(() => {
    localStorage.setItem('session', JSON.stringify({ accessToken: 'phone-token', refreshToken: 'refresh', expiresAt: Date.now() + 3600_000 }));
  });
  await goTo(phone, 4);
  await phone.waitForTimeout(2500);
  await expect(phone.locator('#jump')).toHaveValue('4');
  await expect(phone.locator('#notice')).toBeHidden();
});

test('로그아웃하면 더 보내지 않는다', async ({ browser }) => {
  const remote = server();
  const phone = await device(browser, remote, { width: 390, height: 664 });
  phone.once('dialog', (dialog) => dialog.accept());
  await showBars(phone);
  await phone.getByRole('button', { name: '로그아웃' }).click();
  await expect(phone.getByRole('button', { name: '로그인' })).toBeVisible();
  await goTo(phone, 5);
  await phone.waitForTimeout(2500);
  expect(remote.saved.size).toBe(0);
});
