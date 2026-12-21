import { test, expect } from '@playwright/test';
import { showBars, status } from './helper.js';

// 누른 곳(화면 폭과 높이의 비율)에서 (dx, dy)만큼 움직이고 ms 뒤에 손을 뗀다.
const touch = (page, [fromX, fromY], { dx = 0, dy = 0, ms = 0, end = 'pointerup' } = {}) => page.evaluate(async ({ fromX, fromY, dx, dy, ms, end }) => {
  const x = innerWidth * fromX;
  const y = innerHeight * fromY;
  const fire = (type, clientX, clientY) => document.elementFromPoint(x, y).dispatchEvent(new PointerEvent(type,
    { clientX, clientY, pointerId: 1, pointerType: 'touch', isPrimary: true, button: 0, bubbles: true }));
  fire('pointerdown', x, y);
  await new Promise((resolve) => setTimeout(resolve, ms));
  fire(end, x + dx, y + dy);
}, { fromX, fromY, dx, dy, ms, end });

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  const text = Array.from({ length: 200 }, (_, i) => `${i}번째 문단입니다. `.repeat(8)).join('\n');
  await page.locator('#file').setInputFiles({ name: 'a.txt', mimeType: 'text/plain', buffer: Buffer.from(text) });
  await expect(page.locator('#title')).toHaveText('a.txt');
  await showBars(page);
  await page.getByRole('slider').fill('5');
});

test('위쪽 1/3은 이전 쪽, 나머지는 다음 쪽이다', async ({ page }) => {
  for (const x of [0.1, 0.5, 0.9]) {
    await touch(page, [x, 0.25]);
    await expect.poll(() => status(page)).toMatch(/^4 \//);
    await touch(page, [x, 0.75]);
    await expect.poll(() => status(page)).toMatch(/^5 \//);
  }
});

test('손가락이 조금 밀려도 탭으로 넘어간다', async ({ page }) => {
  await touch(page, [0.1, 0.8], { dx: 14, dy: 12 });
  await expect.poll(() => status(page)).toMatch(/^6 \//);
  await touch(page, [0.9, 0.2], { dx: -14, dy: 12 });
  await expect.poll(() => status(page)).toMatch(/^5 \//);
});

test('어디서 시작하든 민 방향으로 넘어간다', async ({ page }) => {
  await touch(page, [0.2, 0.2], { dx: -60, dy: 40 });
  await expect.poll(() => status(page)).toMatch(/^6 \//);
  await touch(page, [0.7, 0.8], { dx: 60, dy: 40 });
  await expect.poll(() => status(page)).toMatch(/^5 \//);
});

test('위아래로 밀거나, 길게 누르거나, 취소된 터치로는 넘어가지 않는다', async ({ page }) => {
  await touch(page, [0.5, 0.8], { dx: 10, dy: 90 });
  await touch(page, [0.5, 0.8], { ms: 700 });
  await touch(page, [0.5, 0.8], { end: 'pointercancel' });
  await expect.poll(() => status(page)).toMatch(/^5 \//);
});

test('실제로 빠르게 여러 번 눌러도 누른 만큼만 넘어간다', async ({ page, hasTouch }) => {
  test.skip(!hasTouch, '터치 기기에서만 확인한다.');
  const { width, height } = page.viewportSize();
  for (let i = 0; i < 4; i++) await page.touchscreen.tap(width * 0.8, height / 2);
  await expect.poll(() => status(page)).toMatch(/^9 \//);
  expect(await page.evaluate(() => getComputedStyle(document.querySelector('#book')).webkitUserSelect)).toBe('none');
});

test('버튼은 손가락으로 누르기 충분히 크다', async ({ page }) => {
  for (const button of await page.locator('header button, header .open').all()) {
    const { width, height } = await button.boundingBox();
    expect(height).toBeGreaterThanOrEqual(44);
    expect(width).toBeGreaterThanOrEqual(40);
  }
});

test('양손으로 겹쳐 눌러도 확대되지 않고 누른 만큼 넘어간다', async ({ page, hasTouch }) => {
  const result = await page.evaluate(() => {
    const at = (id) => ({ x: innerWidth * (id === 1 ? 0.2 : 0.8), y: innerHeight * 0.6 });
    const target = (id) => document.elementFromPoint(at(id).x, at(id).y);
    const fire = (element, type, id) => element.dispatchEvent(new PointerEvent(type,
      { clientX: at(id).x, clientY: at(id).y, pointerId: id, pointerType: 'touch', isPrimary: id === 1, button: 0, bubbles: true }));
    const [first, second] = [target(1), target(2)];
    fire(first, 'pointerdown', 1);
    fire(second, 'pointerdown', 2);
    fire(first, 'pointerup', 1);
    const kept = second.isConnected; // 쪽이 바뀌어도 누르고 있는 요소가 남아야 손을 떼는 것을 안다.
    fire(second, 'pointerup', 2);
    return { kept, stage: getComputedStyle(document.querySelector('#stage')).touchAction };
  });
  expect(result.stage).toBe('none');
  if (hasTouch) {
    expect(result.kept).toBe(true);
    await expect.poll(() => status(page)).toMatch(/^7 \//);
  }
});

test('본문 밖을 연타해도 확대되지 않는다', async ({ page }) => {
  for (const selector of ['html', 'body', 'header', 'footer', '#status', '#seek']) {
    expect(await page.locator(selector).evaluate((element) => getComputedStyle(element).touchAction), selector).toBe('manipulation');
  }
});
