import { test, expect } from '@playwright/test';

const status = (page) => page.locator('#status');
const jump = (page) => page.getByLabel('이동할 쪽 번호');

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  const text = Array.from({ length: 200 }, (_, i) => `${i}번째 문단입니다. `.repeat(8)).join('\n');
  await page.locator('#file').setInputFiles({ name: 'a.txt', mimeType: 'text/plain', buffer: Buffer.from(text) });
  await expect(status(page)).toHaveText(/^1 \//);
});

test('쪽 번호를 누르고 숫자를 넣으면 그 쪽으로 간다', async ({ page }) => {
  await status(page).click();
  await expect(jump(page)).toBeFocused();
  await page.keyboard.type('12');
  await page.keyboard.press('Enter');
  await expect(status(page)).toHaveText(/^12 \//);
  await expect(jump(page)).toBeHidden();
  await page.keyboard.press('ArrowRight');
  await expect(status(page)).toHaveText(/^13 \//);
});

test('엔터가 없는 아이폰 숫자판에서는 입력을 마치기만 해도 간다', async ({ page }) => {
  await status(page).click();
  await page.keyboard.type('7');
  await jump(page).evaluate((input) => input.blur());
  await expect(status(page)).toHaveText(/^7 \//);
});

test('입력 중에 본문을 누르면 입력한 쪽으로만 가고 더 넘어가지 않는다', async ({ page, hasTouch }) => {
  await status(page).click();
  await page.keyboard.type('7');
  const { width, height } = page.viewportSize();
  if (hasTouch) await page.touchscreen.tap(width / 2, height * 0.6);
  else await page.mouse.click(width / 2, height * 0.6);
  await expect(jump(page)).toBeHidden();
  await expect(status(page)).toHaveText(/^7 \//);
});

test('범위를 넘으면 끝 쪽으로 가고, 취소하거나 숫자가 아니면 그대로다', async ({ page }) => {
  const enter = async (text, key = 'Enter') => {
    await status(page).click();
    await page.keyboard.type(text);
    await page.keyboard.press(key);
    await expect(jump(page)).toBeHidden();
  };
  await enter('5');
  for (const [text, key] of [['', 'Enter'], ['abc', 'Enter'], ['9', 'Escape']]) {
    await enter(text, key);
    await expect(status(page)).toHaveText(/^5 \//);
  }
  await enter('99999');
  await expect(status(page)).toHaveText(/^(\d+) \/ \1$/);
  await enter('0');
  await expect(status(page)).toHaveText(/^1 \//);
});

test('입력칸은 사파리가 저절로 확대하지 않는 크기이고, 열어도 본문이 밀리지 않는다', async ({ page }) => {
  const stage = page.locator('#stage');
  const before = await stage.boundingBox();
  await status(page).click();
  expect(await jump(page).evaluate((input) => parseFloat(getComputedStyle(input).fontSize))).toBeGreaterThanOrEqual(16);
  expect(await stage.boundingBox()).toEqual(before);
});
