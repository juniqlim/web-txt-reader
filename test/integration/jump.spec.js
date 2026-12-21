import { test, expect } from '@playwright/test';
import { showBars, status } from './helper.js';

const jump = (page) => page.getByLabel('이동할 쪽 번호');

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  const text = Array.from({ length: 200 }, (_, i) => `${i}번째 문단입니다. `.repeat(8)).join('\n');
  await page.locator('#file').setInputFiles({ name: 'a.txt', mimeType: 'text/plain', buffer: Buffer.from(text) });
  await expect.poll(() => status(page)).toMatch(/^1 \//);
  await showBars(page);
});

test('쪽 번호를 누르고 숫자를 넣으면 그 쪽으로 간다', async ({ page }) => {
  await jump(page).click();
  await expect(jump(page)).toBeFocused();
  await expect(page.locator('#total')).toBeVisible(); // 전체 쪽수는 고정이고 앞 숫자만 고친다.
  await page.keyboard.type('12');
  await page.keyboard.press('Enter');
  await expect.poll(() => status(page)).toMatch(/^12 \//);
  await expect(jump(page)).not.toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => status(page)).toMatch(/^13 \//);
});

test('엔터가 없는 아이폰 숫자판에서는 입력을 마치기만 해도 간다', async ({ page }) => {
  await jump(page).click();
  await page.keyboard.type('7');
  await jump(page).evaluate((input) => input.blur());
  await expect.poll(() => status(page)).toMatch(/^7 \//);
});

test('입력 중에 본문을 누르면 입력한 쪽으로만 가고 더 넘어가지 않는다', async ({ page, hasTouch }) => {
  await jump(page).click();
  await page.keyboard.type('7');
  const { width, height } = page.viewportSize();
  if (hasTouch) await page.touchscreen.tap(width / 2, height * 0.6);
  else await page.mouse.click(width / 2, height * 0.6);
  await expect(jump(page)).not.toBeFocused();
  await expect.poll(() => status(page)).toMatch(/^7 \//);
});

test('범위를 넘으면 끝 쪽으로 가고, 취소하거나 숫자가 아니면 그대로다', async ({ page }) => {
  const enter = async (text, key = 'Enter') => {
    await jump(page).click();
    await page.keyboard.type(text);
    await page.keyboard.press(key);
    await expect(jump(page)).not.toBeFocused();
  };
  await enter('5');
  for (const [text, key] of [['', 'Enter'], ['abc', 'Enter'], ['9', 'Escape']]) {
    await enter(text, key);
    await expect.poll(() => status(page)).toMatch(/^5 \//);
  }
  await enter('99999');
  await expect.poll(() => status(page)).toMatch(/^(\d+) \/ \1$/);
  await enter('0');
  await expect.poll(() => status(page)).toMatch(/^1 \//);
});

test('입력칸은 사파리가 저절로 확대하지 않는 크기이고, 열어도 본문이 밀리지 않는다', async ({ page }) => {
  const stage = page.locator('#stage');
  const before = await stage.boundingBox();
  await jump(page).click();
  expect(await jump(page).evaluate((input) => parseFloat(getComputedStyle(input).fontSize))).toBeGreaterThanOrEqual(16);
  expect(await stage.boundingBox()).toEqual(before);
});

test('입력하는 동안 화면이 다시 나뉘어도 입력한 숫자가 지워지지 않는다', async ({ page }) => {
  await jump(page).click();
  await page.keyboard.type('1');
  const { width, height } = page.viewportSize();
  await page.setViewportSize({ width, height: height - 100 });
  await expect.poll(async () => (await page.locator('#stage').boundingBox()).height).toBe(height - 100);
  await page.waitForTimeout(200);
  await page.keyboard.type('2');
  await page.keyboard.press('Enter');
  await expect.poll(() => status(page)).toMatch(/^12 \//);
});

test('글자 크기와 화면이 달라도 비율을 넣으면 같은 자리로 가고, 되돌아와도 같은 쪽이다', async ({ page }) => {
  const percent = page.getByLabel('이동할 비율');
  const goTo = async (value) => {
    await percent.click();
    await page.keyboard.type(value);
    await page.keyboard.press('Enter');
  };
  const size = page.viewportSize();
  await expect(percent).toHaveValue('0.0');
  await jump(page).click();
  await page.keyboard.type('9');
  await page.keyboard.press('Enter');
  const here = await status(page);
  const spot = await percent.inputValue();

  // 다른 기기처럼 화면과 글자 크기를 바꾼다.
  await page.keyboard.press('Home');
  await page.setViewportSize({ width: 700, height: 500 });
  await page.getByRole('button', { name: '글자 크게' }).click();
  await expect.poll(() => status(page)).not.toContain(here.split(' / ')[1]);
  await goTo(spot);
  expect(Number(await percent.inputValue())).toBeLessThanOrEqual(Number(spot));
  await page.keyboard.press('ArrowRight');
  expect(Number(await percent.inputValue())).toBeGreaterThan(Number(spot));

  await page.setViewportSize(size);
  await page.getByRole('button', { name: '글자 작게' }).click();
  await expect.poll(() => status(page)).toContain(here.split(' / ')[1]);
  await goTo(`${spot.replace('.', ',')}%`); // 아이폰 숫자판은 지역에 따라 쉼표를 쓴다.
  expect(await status(page)).toBe(here);
  await goTo('100');
  await expect.poll(() => status(page)).toMatch(/^(\d+) \/ \1$/);
});
