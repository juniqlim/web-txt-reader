import { test, expect } from '@playwright/test';
import { showBars, status } from './helper.js';

const open = async (page, name, text) => {
  await page.locator('#file').setInputFiles({ name, mimeType: 'text/plain', buffer: Buffer.from(text) });
  await expect(page.locator('#title')).toHaveText(name);
  await expect(page.locator('#loading')).toBeHidden();
};
const input = (page) => page.getByRole('searchbox', { name: '찾을 말' });
const results = (page) => page.locator('#results button');
const openSearch = async (page) => {
  await showBars(page);
  await page.getByRole('button', { name: '검색' }).click();
  await expect(page.locator('#search')).toBeVisible();
};
const highlighted = (page) => page.locator('#book mark').allTextContents().then((all) => all.join(''));

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#find')).toBeHidden(); // 책이 없으면 찾을 것도 없다.
  await open(page, 'a.txt', Array.from({ length: 200 }, (_, i) => `${i}번째 문단입니다. `.repeat(8) + (i % 90 === 70 ? '숨은 보물' : '')).join('\n'));
});

test('찾은 곳을 누르면 그 쪽으로 가서 찾은 말을 표시한다', async ({ page }) => {
  await openSearch(page);
  await expect(input(page)).toBeFocused();
  await input(page).fill('숨은보물');
  await expect(results(page)).toHaveCount(2);
  await expect(page.locator('#found')).toHaveText('2곳');
  await results(page).nth(1).click();
  await expect(page.locator('#search')).toBeHidden();
  await expect(page.locator('header')).toBeHidden(); // 바가 찾은 말을 가리지 않는다.
  await expect(page.locator('#book')).toContainText('숨은 보물');
  expect(await highlighted(page)).toBe('숨은 보물');
  expect(await page.evaluate(() => localStorage.getItem('screen'))).not.toContain('<mark>');
  const here = await status(page);
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => status(page)).not.toBe(here);
  expect(await highlighted(page)).toBe('');
});

test('다시 열면 검색어와 결과가 남아 있어 다음 결과로 이어 간다', async ({ page }) => {
  await openSearch(page);
  await input(page).fill('숨은 보물');
  await results(page).first().click();
  await openSearch(page);
  await expect(input(page)).toHaveValue('숨은 보물');
  await expect(results(page).first()).toBeFocused();
  await results(page).nth(1).click();
  await expect(page.locator('#book')).toContainText('160번째');
});

test('화면이 다시 나뉘어도 찾은 말이 표시되어 있다', async ({ page }) => {
  await openSearch(page);
  await input(page).fill('숨은 보물');
  await results(page).first().click();
  const before = await status(page);
  await page.setViewportSize({ width: 500, height: 400 });
  await expect.poll(() => status(page)).not.toBe(before);
  expect(await highlighted(page)).toMatch(/^숨/);
});

test('단축키로 열고, 닫으면 읽던 자리 그대로다', async ({ page }) => {
  const before = await status(page);
  await page.keyboard.press('ControlOrMeta+f');
  await expect(input(page)).toBeFocused();
  await page.keyboard.type('a b');
  await page.keyboard.press('ArrowLeft');
  await expect(page.locator('#found')).toHaveText('찾는 말이 없어요.');
  await page.keyboard.press('Escape');
  await expect(page.locator('#search')).toBeHidden();
  await expect(page.locator('header')).toBeHidden();
  expect(await status(page)).toBe(before);
});

test('다른 책을 열면 이전 책의 결과를 지운다', async ({ page }) => {
  await openSearch(page);
  await input(page).fill('숨은 보물');
  await expect(results(page)).toHaveCount(2);
  await page.getByRole('button', { name: '닫기' }).click();
  await open(page, 'b.txt', '다른 책');
  await openSearch(page);
  await expect(input(page)).toHaveValue('');
  await expect(results(page)).toHaveCount(0);
});

test('좁은 폰에서도 위쪽 바의 버튼이 화면 밖으로 나가지 않는다', async ({ page }) => {
  await showBars(page);
  await page.evaluate(() => { document.querySelector('#sync').textContent = '로그아웃'; });
  for (const width of [390, 375, 360, 320]) {
    await page.setViewportSize({ width, height: 664 });
    const right = await page.evaluate(() => Math.max(...[...document.querySelectorAll('header button, .open')].map((el) => el.getBoundingClientRect().right)));
    expect(right).toBeLessThanOrEqual(width);
  }
});
