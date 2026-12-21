import { test, expect } from '@playwright/test';

const longText = Array.from({ length: 300 }, (_, i) => `${i + 1}번째 문단입니다. `.repeat(8)).join('\n');
const pick = (page, buffer, name = 'CH01.TXT') =>
  page.locator('#file').setInputFiles({ name, mimeType: 'text/plain', buffer: Buffer.from(buffer) });
const open = async (page, buffer) => {
  await pick(page, buffer);
  await expect(page.locator('#title')).toHaveText('CH01.TXT');
};
const status = (page) => page.locator('#status');
const total = async (page) => Number((await status(page).textContent()).split('/')[1]);

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

test('CP949 확장 한글(똠)을 읽는다', async ({ page }) => {
  await open(page, [0x8c, 0x63, 0xc7, 0xd1]);
  await expect(page.locator('#book p')).toHaveText('똠한');
});

test('파일 내용의 HTML은 실행하지 않고 글자로 보여준다', async ({ page }) => {
  await open(page, '<b>굵게</b>');
  await expect(page.locator('#book p')).toHaveText('<b>굵게</b>');
});

test('키보드와 화면 클릭으로 페이지를 넘긴다', async ({ page }) => {
  await open(page, longText);
  await expect(status(page)).toHaveText(/^1 \/ \d+$/);
  await page.keyboard.press('ArrowRight');
  await expect(status(page)).toHaveText(/^2 \//);
  const box = await page.locator('#stage').boundingBox();
  await page.mouse.click(box.x + box.width * 0.9, box.y + 100);
  await expect(status(page)).toHaveText(/^3 \//);
  await page.mouse.click(box.x + box.width * 0.1, box.y + 100);
  await expect(status(page)).toHaveText(/^2 \//);
});

test('마지막 페이지에 마지막 문단이 온전히 보인다', async ({ page }) => {
  await open(page, longText);
  await page.keyboard.press('End');
  const n = await total(page);
  await expect(status(page)).toHaveText(`${n} / ${n}`);
  const { last, view } = await page.evaluate(() => {
    const rects = document.querySelector('#book p:last-child').getClientRects();
    const r = rects[rects.length - 1];
    const v = document.querySelector('#book').getBoundingClientRect();
    return { last: [r.left, r.right], view: [v.left, v.right] };
  });
  expect(last[0]).toBeGreaterThanOrEqual(view[0] - 1);
  expect(last[1]).toBeLessThanOrEqual(view[1] + 1);
});

test('화면 크기가 바뀌어도 읽던 위치 근처에 머문다', async ({ page }) => {
  await open(page, longText);
  await page.keyboard.press('End');
  await page.setViewportSize({ width: 390, height: 600 });
  await expect(async () => {
    const [now, n] = (await status(page).textContent()).split(' / ').map(Number);
    expect(now).toBe(n);
  }).toPass();
});

test('파일을 화면에 끌어다 놓으면 열린다', async ({ page }) => {
  const prevented = await page.evaluate(() => {
    const dataTransfer = new DataTransfer();
    dataTransfer.items.add(new File(['끌어온 파일'], 'drop.txt', { type: 'text/plain' }));
    const fire = (type) => !document.body.dispatchEvent(
      new DragEvent(type, { dataTransfer, bubbles: true, cancelable: true }));
    return [fire('dragover'), fire('drop')];
  });
  expect(prevented).toEqual([true, true]); // 막지 않으면 브라우저가 파일로 이동해 버린다.
  await expect(page.locator('#book p')).toHaveText('끌어온 파일');
  await expect(page.locator('#title')).toHaveText('drop.txt');
});
