import { test, expect } from '@playwright/test';
import { status } from './helper.js';

const fixture = (name) => new URL(`../fixtures/${name}`, import.meta.url).pathname;
const pick = (page, file) => page.locator('#file').setInputFiles(file);
const all = (page) => page.locator('#measure').textContent();

test.beforeEach(({ page }) => page.goto('/'));

test('PDF를 열면 글자만 뽑아 문단으로 이어 보여준다', async ({ page }) => {
  await pick(page, fixture('book.pdf'));
  await expect(page.locator('#title')).toHaveText('book.pdf');
  await expect(page.locator('#measure p')).toHaveCount(8);
  await expect(page.locator('#measure p').nth(2)).toHaveText(/^둘째 문단\. 이 글은 시험용으로 .* 이어 붙여야 한다\.$/);
  const text = await all(page);
  expect(text).toContain('such as responsibility must'); // 단 끝에서 잘린 단어
  expect(text).not.toContain('시험용 책'); // 머리말
});

test('PDF도 새로고침하면 읽던 글이 남는다', async ({ page }) => {
  await pick(page, fixture('book.pdf'));
  await expect(page.locator('#title')).toHaveText('book.pdf');
  const text = await all(page);
  await expect(async () => {
    await page.reload();
    await expect(page.locator('#measure p')).toHaveCount(8, { timeout: 1000 });
  }).toPass();
  expect(await all(page)).toBe(text);
});

test('글자가 없는 스캔 PDF는 이유를 알리고 보던 책을 그대로 둔다', async ({ page }) => {
  await pick(page, { name: 'a.txt', mimeType: 'text/plain', buffer: Buffer.from('보던 책') });
  await expect(page.locator('#book')).toHaveText('보던 책');
  await pick(page, fixture('scan.pdf'));
  await expect(page.locator('#notice')).toContainText('글자가 들어 있지 않아요');
  await expect(page.locator('#loading')).toBeHidden();
  await expect(page.locator('#book')).toHaveText('보던 책');
  await expect.poll(() => status(page)).toBe('1 / 1');
  await page.locator('#notice').click();
  await expect(page.locator('#notice')).toBeHidden();
});

test('TXT만 읽을 때는 PDF 도구를 내려받지 않는다', async ({ page }) => {
  const requested = [];
  page.on('request', (request) => requested.push(request.url()));
  await page.reload();
  await pick(page, { name: 'a.txt', mimeType: 'text/plain', buffer: Buffer.from('글') });
  await expect(page.locator('#book')).toHaveText('글');
  expect(requested.filter((url) => url.includes('vendor'))).toEqual([]);
});
