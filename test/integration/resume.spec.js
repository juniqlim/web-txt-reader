import { test, expect } from '@playwright/test';
import { showBars, status } from './helper.js';

const bookText = (label) => Array.from({ length: 200 }, (_, i) => `${label} ${i}번째 문단입니다. `.repeat(8)).join('\n');
const open = async (page, name, text) => {
  await page.locator('#file').setInputFiles({ name, mimeType: 'text/plain', buffer: Buffer.from(text) });
  await expect(page.locator('#title')).toHaveText(name);
  await expect(page.locator('#loading')).toBeHidden();
};
const goTo = async (page, number) => {
  await showBars(page);
  await page.getByRole('slider').fill(String(number));
};

test('다시 열면 마지막 책이 읽던 쪽에서 열린다', async ({ page }) => {
  await page.goto('/');
  await open(page, 'a.txt', bookText('가'));
  await goTo(page, 7);
  const text = await page.locator('#book').textContent();
  await page.reload();
  await expect(page.locator('#title')).toHaveText('a.txt');
  await expect.poll(() => status(page)).toMatch(/^7 \//);
  expect(await page.locator('#book').textContent()).toBe(text);
});

test('책마다 읽던 쪽을 따로 기억한다', async ({ page }) => {
  await page.goto('/');
  await open(page, 'a.txt', bookText('가'));
  await goTo(page, 7);
  await open(page, 'b.txt', bookText('나'));
  await expect.poll(() => status(page)).toMatch(/^1 \//);
  await goTo(page, 3);
  await open(page, 'a.txt', bookText('가'));
  await expect.poll(() => status(page)).toMatch(/^7 \//);
  await page.reload();
  await expect(page.locator('#title')).toHaveText('a.txt');
  await expect.poll(() => status(page)).toMatch(/^7 \//);
});

test('이름이 같아도 내용 크기가 다르면 다른 책으로 본다', async ({ page }) => {
  await page.goto('/');
  await open(page, 'a.txt', bookText('가'));
  await goTo(page, 7);
  await open(page, 'a.txt', '짧은 다른 책');
  await expect.poll(() => status(page)).toBe('1 / 1');
});

test('저장할 수 없는 브라우저에서도 책은 읽을 수 있다', async ({ page }) => {
  await page.addInitScript(() => { IDBFactory.prototype.open = () => { throw new Error('저장소 없음'); }; });
  await page.goto('/');
  await open(page, 'a.txt', bookText('가'));
  await goTo(page, 2);
  await expect.poll(() => status(page)).toMatch(/^2 \//);
});

test('저장한 책을 다 읽어오기 전에도 읽던 쪽이 바로 보인다', async ({ page }) => {
  // 새로고침한 뒤에는 저장소가 영영 응답하지 않게 해, 책 없이 그린 화면만 본다.
  await page.addInitScript(() => {
    if (sessionStorage.getItem('hold')) IDBFactory.prototype.open = () => ({});
  });
  await page.goto('/');
  await open(page, 'a.txt', bookText('<b>가</b>'));
  await showBars(page);
  await page.getByRole('button', { name: '글자 크게' }).click();
  await goTo(page, 7);
  const seen = () => page.evaluate(() => ['title', 'jump', 'total', 'percent', 'book'].map((id) => document.getElementById(id).value ?? document.getElementById(id).textContent)
    .concat(getComputedStyle(document.getElementById('book')).fontSize, document.getElementById('book').offsetWidth));
  const before = await seen();
  await page.evaluate(() => sessionStorage.setItem('hold', '1'));
  await page.reload();
  expect(await seen()).toEqual(before);
  await expect(page.locator('#loading')).toBeHidden();
  await expect(page.locator('#seek')).toHaveValue('7');
  expect(await page.locator('#book b').count()).toBe(0);
});

test('저장한 책이 지워졌으면 처음 화면으로 돌아간다', async ({ page }) => {
  await page.goto('/');
  await open(page, 'a.txt', bookText('가'));
  await page.evaluate(() => new Promise((resolve, reject) => {
    const request = indexedDB.deleteDatabase('web-txt-reader');
    request.onsuccess = resolve;
    request.onerror = reject;
  }));
  await page.reload();
  await expect(page.locator('#book')).toContainText('끌어다 놓으세요');
  await expect(page.locator('#title')).toHaveText('');
});

test('같은 책을 다시 골라도 여는 중임을 보여준다', async ({ page }) => {
  await page.goto('/');
  await open(page, 'a.txt', bookText('가'));
  await page.evaluate(() => { File.prototype.arrayBuffer = () => new Promise(() => {}); });
  await page.locator('#file').setInputFiles({ name: 'a.txt', mimeType: 'text/plain', buffer: Buffer.from('가') });
  await expect(page.locator('#loading')).toBeVisible();
});

test('저장한 책을 못 읽어와도 그새 고른 책은 끊기지 않고 열린다', async ({ page }) => {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('fail')) return;
    const readFile = File.prototype.arrayBuffer;
    File.prototype.arrayBuffer = async function () {
      await new Promise((resolve) => { window.finishReading = resolve; });
      return readFile.call(this);
    };
    IDBFactory.prototype.open = () => {
      const request = { error: new Error('저장소 고장') };
      window.failStorage = () => request.onerror();
      return request;
    };
  });
  await page.goto('/');
  await open(page, 'a.txt', bookText('가'));
  await page.evaluate(() => sessionStorage.setItem('fail', '1'));
  await page.reload();
  await page.locator('#file').setInputFiles({ name: 'b.txt', mimeType: 'text/plain', buffer: Buffer.from('나') });
  await page.waitForFunction(() => window.finishReading);
  await page.evaluate(() => failStorage());
  await page.waitForTimeout(200);
  await page.evaluate(() => finishReading());
  await expect(page.locator('#title')).toHaveText('b.txt');
  await expect(page.locator('#book')).toHaveText('나');
});

test('떠나려다 취소해도 계속 읽을 수 있다', async ({ page }) => {
  await page.goto('/');
  await open(page, 'a.txt', bookText('가'));
  await goTo(page, 7);
  await page.evaluate(() => { dispatchEvent(new Event('beforeunload')); });
  await expect(page.locator('#measure')).toHaveJSProperty('hidden', true);
  await expect(page.locator('#measure')).toHaveJSProperty('hidden', false);
  await expect.poll(() => status(page)).toMatch(/^7 \//);
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => status(page)).toMatch(/^8 \//);
});
