import { test, expect } from '@playwright/test';
import { showBars } from './helper.js';

const CODE = 'testcode';
const book = Array.from({ length: 300 }, (_, i) => `${i}번째 문단입니다. `.repeat(8)).join('\n');

// Supabase의 reader_sync를 흉내 낸다. 두 기기가 같은 저장소를 본다.
const server = () => {
  const saved = new Map();
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
  const handle = async (route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const { code, book: id, letter, read_at: readAt } = route.request().postDataJSON();
    if (code !== CODE) return route.fulfill({ status: 403, headers: cors, json: { code: '28000', message: 'wrong code' } });
    const last = saved.get(id);
    if (letter !== undefined && (!last || readAt > last.latest_read_at)) saved.set(id, { latest_letter: letter, latest_read_at: readAt });
    return route.fulfill({ headers: cors, json: saved.has(id) ? [saved.get(id)] : [] });
  };
  return { saved, handle };
};

const device = async (browser, remote, viewport) => {
  // 서비스 워커가 있으면 WebKit은 가로채기를 건너뛰고 실제 서버로 보낸다.
  const context = await browser.newContext({ viewport, serviceWorkers: 'block' });
  await context.route('https://zuvifgiiahbypxsvnzvg.supabase.co/**', remote.handle);
  const page = await context.newPage();
  await page.goto('/');
  await page.locator('#file').setInputFiles({ name: 'a.txt', mimeType: 'text/plain', buffer: Buffer.from(book) });
  await expect(page.locator('#jump')).toHaveValue('1');
  return page;
};

const connect = async (page, code) => {
  page.once('dialog', (dialog) => dialog.accept(code));
  await showBars(page);
  await page.getByRole('button', { name: '연결' }).click();
};

const goTo = async (page, number) => {
  await showBars(page);
  await page.locator('#jump').fill(String(number));
  await page.locator('#jump').press('Enter');
};

test('한 기기에서 읽은 자리를 다른 기기에서 이어 읽는다', async ({ browser }) => {
  const remote = server();
  const phone = await device(browser, remote, { width: 390, height: 664 });
  await connect(phone, 'TEST-CODE');
  await expect(phone.getByRole('button', { name: '연결됨' })).toBeVisible();
  await goTo(phone, 9);
  await expect.poll(() => remote.saved.size, { timeout: 5000 }).toBe(1);
  const spot = Number(await phone.locator('#percent').inputValue());

  const mac = await device(browser, remote, { width: 1000, height: 700 });
  await connect(mac, CODE);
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

test('이 기기에서 더 나중에 읽었거나 같은 쪽이면 권하지 않는다', async ({ browser }) => {
  const remote = server();
  const phone = await device(browser, remote, { width: 390, height: 664 });
  await connect(phone, CODE);
  await goTo(phone, 3);
  await expect.poll(() => remote.saved.size, { timeout: 5000 }).toBe(1);
  await phone.reload();
  await expect(phone.locator('#jump')).toHaveValue('3');
  await phone.waitForTimeout(500);
  await expect(phone.getByRole('button', { name: /이어 읽/ })).toBeHidden();
});

test('코드가 틀리면 연결하지 않고, 서버에 닿지 않아도 읽기는 그대로다', async ({ browser }) => {
  const remote = server();
  const phone = await device(browser, remote, { width: 390, height: 664 });
  await connect(phone, 'wrong');
  await expect(phone.locator('#notice')).toContainText('연결 코드');
  await expect(phone.getByRole('button', { name: '연결', exact: true })).toBeVisible();

  await phone.locator('#notice').click();
  await phone.context().unroute('https://zuvifgiiahbypxsvnzvg.supabase.co/**');
  await phone.context().route('https://zuvifgiiahbypxsvnzvg.supabase.co/**', (route) => route.abort());
  await phone.evaluate((code) => localStorage.setItem('syncCode', code), CODE);
  await goTo(phone, 4);
  await phone.waitForTimeout(2500);
  await expect(phone.locator('#jump')).toHaveValue('4');
  await expect(phone.locator('#notice')).toBeHidden();
});

test('연결을 끊으면 더 보내지 않는다', async ({ browser }) => {
  const remote = server();
  const phone = await device(browser, remote, { width: 390, height: 664 });
  await connect(phone, CODE);
  phone.once('dialog', (dialog) => dialog.accept());
  await phone.getByRole('button', { name: '연결됨' }).click();
  await expect(phone.getByRole('button', { name: '연결', exact: true })).toBeVisible();
  await goTo(phone, 5);
  await phone.waitForTimeout(2500);
  expect(remote.saved.size).toBe(0);
});
