import { test, expect } from '@playwright/test';

const bookText = (label) => Array.from({ length: 200 }, (_, i) => `${label} ${i}번째 문단입니다. `.repeat(8)).join('\n');
const open = async (page, name, text) => {
  await page.locator('#file').setInputFiles({ name, mimeType: 'text/plain', buffer: Buffer.from(text) });
  await expect(page.locator('#title')).toHaveText(name);
  await expect(page.locator('#loading')).toBeHidden();
};
const goTo = (page, number) => page.getByRole('slider').fill(String(number));
const status = (page) => page.locator('#status');

test('다시 열면 마지막 책이 읽던 쪽에서 열린다', async ({ page }) => {
  await page.goto('/');
  await open(page, 'a.txt', bookText('가'));
  await goTo(page, 7);
  const text = await page.locator('#book').textContent();
  await page.reload();
  await expect(page.locator('#title')).toHaveText('a.txt');
  await expect(status(page)).toHaveText(/^7 \//);
  expect(await page.locator('#book').textContent()).toBe(text);
});

test('책마다 읽던 쪽을 따로 기억한다', async ({ page }) => {
  await page.goto('/');
  await open(page, 'a.txt', bookText('가'));
  await goTo(page, 7);
  await open(page, 'b.txt', bookText('나'));
  await expect(status(page)).toHaveText(/^1 \//);
  await goTo(page, 3);
  await open(page, 'a.txt', bookText('가'));
  await expect(status(page)).toHaveText(/^7 \//);
  await page.reload();
  await expect(page.locator('#title')).toHaveText('a.txt');
  await expect(status(page)).toHaveText(/^7 \//);
});

test('이름이 같아도 내용 크기가 다르면 다른 책으로 본다', async ({ page }) => {
  await page.goto('/');
  await open(page, 'a.txt', bookText('가'));
  await goTo(page, 7);
  await open(page, 'a.txt', '짧은 다른 책');
  await expect(status(page)).toHaveText('1 / 1');
});

test('저장할 수 없는 브라우저에서도 책은 읽을 수 있다', async ({ page }) => {
  await page.addInitScript(() => { IDBFactory.prototype.open = () => { throw new Error('저장소 없음'); }; });
  await page.goto('/');
  await open(page, 'a.txt', bookText('가'));
  await goTo(page, 2);
  await expect(status(page)).toHaveText(/^2 \//);
});
