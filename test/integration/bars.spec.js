import { test, expect } from '@playwright/test';
import { status } from './helper.js';

const tapCenter = async (page, hasTouch) => {
  const { width, height } = page.viewportSize();
  await (hasTouch ? page.touchscreen.tap(width / 2, height / 2) : page.mouse.click(width / 2, height / 2));
};

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('header')).toBeVisible(); // 책을 열기 전에는 파일 열기가 보여야 한다.
  const text = Array.from({ length: 200 }, (_, i) => `${i}번째 문단입니다. `.repeat(8)).join('\n');
  await page.locator('#file').setInputFiles({ name: 'a.txt', mimeType: 'text/plain', buffer: Buffer.from(text) });
  await expect.poll(() => status(page)).toMatch(/^1 \//);
});

test('책을 열면 글만 보이고, 가운데를 누를 때마다 바가 나왔다 들어간다', async ({ page, hasTouch }) => {
  const seen = () => page.evaluate(() => [document.querySelector('#jump').value, document.querySelector('#total').textContent, document.querySelector('#book').textContent]);
  const before = await seen();
  for (const selector of ['header', 'footer']) await expect(page.locator(selector)).toBeHidden();
  await tapCenter(page, hasTouch);
  for (const selector of ['header', 'footer']) await expect(page.locator(selector)).toBeVisible();
  expect(await seen()).toEqual(before); // 글이 밀리거나 쪽이 바뀌지 않는다.
  await tapCenter(page, hasTouch);
  for (const selector of ['header', 'footer']) await expect(page.locator(selector)).toBeHidden();
  expect(await seen()).toEqual(before);
});

test('바가 보여도 가운데 밖을 누르면 쪽이 넘어가고 바는 그대로다', async ({ page, hasTouch }) => {
  await tapCenter(page, hasTouch);
  const { width, height } = page.viewportSize();
  await (hasTouch ? page.touchscreen.tap(width / 2, height * 0.8) : page.mouse.click(width / 2, height * 0.8));
  await expect.poll(() => status(page)).toMatch(/^2 \//);
  await expect(page.locator('footer')).toBeVisible();
});

test('키보드로도 바를 켜고 끈다', async ({ page }) => {
  await page.keyboard.press('Escape');
  await expect(page.locator('header')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('header')).toBeHidden();
});

test('다시 열면 바 없이 글부터 보인다', async ({ page }) => {
  await page.waitForFunction(() => localStorage.getItem('screen'));
  await page.reload({ waitUntil: 'commit' });
  await expect(page.locator('#book')).toContainText('0번째 문단');
  await expect(page.locator('header')).toBeHidden();
});

test('책을 열기 전 안내문은 위쪽 바에 가리지 않는다', async ({ browser }) => {
  const page = await browser.newPage();
  await page.goto('/');
  const header = await page.locator('header').boundingBox();
  const guide = await page.locator('#book p').boundingBox();
  expect(guide.y).toBeGreaterThanOrEqual(header.y + header.height);
  await page.close();
});

test('폰에서도 이동 바가 아래 바의 절반을 넘고, 숫자는 잘리지 않는다', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 664 });
  await page.keyboard.press('Escape');
  await page.keyboard.press('End');
  const { seek, clipped } = await page.evaluate(() => ({
    seek: document.querySelector('#seek').offsetWidth,
    clipped: ['jump', 'percent'].filter((id) => { const input = document.getElementById(id); return input.scrollWidth > input.clientWidth; }),
  }));
  expect(seek).toBeGreaterThan((390 - 48) / 2);
  expect(clipped).toEqual([]);
});
