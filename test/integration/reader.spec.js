import { test, expect } from '@playwright/test';
import { showBars, status } from './helper.js';

const longText = Array.from({ length: 300 }, (_, i) => `${i + 1}번째 문단입니다. `.repeat(8)).join('\n');
const pick = (page, buffer, name = 'CH01.TXT') =>
  page.locator('#file').setInputFiles({ name, mimeType: 'text/plain', buffer: Buffer.from(buffer) });
const open = async (page, buffer) => {
  await pick(page, buffer);
  await expect(page.locator('#title')).toHaveText('CH01.TXT');
};
const total = async (page) => Number((await status(page)).split('/')[1]);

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
  await expect.poll(() => status(page)).toMatch(/^1 \/ \d+$/);
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => status(page)).toMatch(/^2 \//);
  const box = await page.locator('#stage').boundingBox();
  await page.mouse.click(box.x + box.width * 0.1, box.y + box.height * 0.9);
  await expect.poll(() => status(page)).toMatch(/^3 \//);
  await page.mouse.click(box.x + box.width * 0.9, box.y + box.height * 0.1);
  await expect.poll(() => status(page)).toMatch(/^2 \//);
});

test('마지막 페이지에 마지막 문단이 온전히 보인다', async ({ page }) => {
  await open(page, longText);
  await page.keyboard.press('End');
  const n = await total(page);
  await expect.poll(() => status(page)).toBe(`${n} / ${n}`);
  const { last, view } = await page.evaluate(() => {
    const rects = document.querySelector('#book p:last-child').getClientRects();
    const r = rects[rects.length - 1];
    const v = document.querySelector('#book').getBoundingClientRect();
    return { last: [r.left, r.right], view: [v.left, v.right] };
  });
  expect(last[0]).toBeGreaterThanOrEqual(view[0] - 1);
  expect(last[1]).toBeLessThanOrEqual(view[1] + 1);
});

// 문단 길이가 고르지 않으면 쪽 비율만으로는 읽던 곳을 찾을 수 없다. 번호를 붙여 어느 부분이든 구별되게 한다.
const unevenParagraphs = Array.from({ length: 300 }, (_, i) =>
  i < 150 ? `짧은 문단 ${i}` : Array.from({ length: 20 }, (_, j) => `${i}-${j}번째 문장입니다.`).join(' '));
const unevenText = unevenParagraphs.join('\n');
const letters = (text) => text.replace(/\s/g, '');
const pageText = async (page) => letters((await page.locator('#book p').allTextContents()).join(''));

// 지금 쪽이 책 전체에서 차지하는 글자 범위
const pageRange = async (page) => {
  const text = await pageText(page);
  const start = letters(unevenText).indexOf(text.slice(0, 40));
  return [start, start + text.length];
};
const expectVisible = async (page, letter) => {
  const [start, end] = await pageRange(page);
  expect(start).toBeLessThanOrEqual(letter);
  expect(end).toBeGreaterThan(letter);
};

test('모든 쪽을 이으면 빠지거나 겹치는 글자 없이 원문이 되고, 쪽마다 화면 안에 다 들어온다', async ({ page }) => {
  await open(page, unevenText);
  const n = await total(page);
  let all = '';
  for (let i = 1; i <= n; i++) {
    all += await pageText(page);
    const overflow = await page.evaluate(() => {
      const last = document.querySelector('#book p:last-child').getBoundingClientRect();
      return last.bottom - document.querySelector('#book').getBoundingClientRect().bottom;
    });
    expect(overflow).toBeLessThanOrEqual(1);
    await page.keyboard.press('ArrowRight');
  }
  expect(all).toBe(letters(unevenText));
});

test('큰 책도 빨리 넘어가도록 지금 쪽만 그린다', async ({ page }) => {
  await open(page, unevenText);
  await showBars(page);
  await page.getByRole('slider').fill('5');
  expect(await page.locator('#book p').count()).toBeLessThan(50);
});

test('화면 크기를 바꿨다 되돌려도 읽던 글자가 보인다', async ({ page }) => {
  await open(page, unevenText);
  const n = await total(page);
  await showBars(page);
  await page.getByRole('slider').fill(String(Math.round(n / 2)));
  const [letter] = await pageRange(page);
  const original = page.viewportSize();
  for (const size of [{ width: 390, height: 600 }, { width: 700, height: 390 }, original]) {
    const before = await status(page);
    await page.setViewportSize(size);
    await expect.poll(() => status(page)).not.toBe(before);
    await expectVisible(page, letter);
  }
  await expect.poll(() => status(page)).toBe(`${Math.round(n / 2)} / ${n}`);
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

// 파일 읽기를 테스트가 release(이름)를 부를 때까지 붙잡아 느린 읽기(iCloud 내려받기 등)를 흉내 낸다.
const holdReads = (page) => page.evaluate(() => {
  const original = File.prototype.arrayBuffer;
  const gates = {};
  window.release = (name) => gates[name]();
  File.prototype.arrayBuffer = async function () {
    await new Promise((resolve) => { gates[this.name] = resolve; });
    return original.call(this);
  };
});

test('파일을 읽는 동안 진행 중임을 보여주고 끝나면 숨긴다', async ({ page }) => {
  await holdReads(page);
  await pick(page, '본문', 'slow.txt');
  await expect(page.locator('#loading')).toBeVisible();
  await expect(page.locator('#loading')).toContainText('slow.txt');
  await page.waitForTimeout(100);
  await page.evaluate(() => release('slow.txt'));
  await expect(page.locator('#book p')).toHaveText('본문');
  await expect(page.locator('#loading')).toBeHidden();
});

test('읽기에 실패하면 진행 표시를 숨기고 알린다', async ({ page }) => {
  await page.evaluate(() => { File.prototype.arrayBuffer = () => Promise.reject(new Error('읽기 실패')); });
  await pick(page, '본문');
  await expect(page.locator('#notice')).toContainText('읽지 못했어요');
  await expect(page.locator('#loading')).toBeHidden();
});

test('여는 중에 다른 파일을 열면 나중에 고른 파일이 남는다', async ({ page }) => {
  await holdReads(page);
  await pick(page, '첫째', 'a.txt');
  await expect(page.locator('#loading')).toContainText('a.txt');
  await page.evaluate(() => {
    const dataTransfer = new DataTransfer();
    dataTransfer.items.add(new File(['둘째'], 'b.txt'));
    document.body.dispatchEvent(new DragEvent('drop', { dataTransfer, bubbles: true, cancelable: true }));
  });
  await expect(page.locator('#loading')).toContainText('b.txt');
  await page.waitForTimeout(100);
  await page.evaluate(() => release('b.txt'));
  await expect(page.locator('#book p')).toHaveText('둘째');
  await page.evaluate(() => release('a.txt'));
  await page.waitForTimeout(100);
  await expect(page.locator('#book p')).toHaveText('둘째');
  await expect(page.locator('#title')).toHaveText('b.txt');
});

const background = (page) => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
const DAY = 'rgb(250, 248, 243)';
const NIGHT = 'rgb(28, 26, 23)';

test('주간과 야간을 전환하고 새로고침해도 유지한다', async ({ page }) => {
  expect(await background(page)).toBe(DAY);
  await showBars(page);
  await page.getByRole('button', { name: '야간' }).click();
  expect(await background(page)).toBe(NIGHT);
  await page.reload();
  expect(await background(page)).toBe(NIGHT);
  await page.getByRole('button', { name: '주간' }).click();
  expect(await background(page)).toBe(DAY);
});

test('고른 적이 없으면 기기 설정을 따른다', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  expect(await background(page)).toBe(NIGHT);
  await expect(page.getByRole('button', { name: '주간' })).toBeVisible();
});

test('이동 바로 원하는 페이지로 바로 간다', async ({ page }) => {
  const seek = page.getByRole('slider', { name: '페이지 이동' });
  await expect(seek).toBeHidden();
  await open(page, longText);
  const n = await total(page);
  await showBars(page);
  const box = await seek.boundingBox();
  const y = box.y + box.height / 2;
  await page.mouse.move(box.x + 9, y);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, y, { steps: 5 });
  const middle = Number((await status(page)).split('/')[0]);
  expect(Math.abs(middle - n / 2)).toBeLessThan(n * 0.1);
  await page.mouse.move(box.x + box.width - 1, y, { steps: 5 });
  await page.mouse.up();
  await expect.poll(() => status(page)).toBe(`${n} / ${n}`);
  await page.keyboard.press('ArrowLeft');
  await expect.poll(() => status(page)).toBe(`${n - 1} / ${n}`);
  await expect(seek).toHaveValue(String(n - 1));
});

test('이동 바와 쪽 번호는 얇은 한 줄만 차지한다', async ({ page }) => {
  await open(page, longText);
  await showBars(page);
  expect((await page.locator('footer').boundingBox()).height).toBeLessThanOrEqual(32);
});

const fontSize = (page) => page.locator('#book').evaluate((book) => parseFloat(getComputedStyle(book).fontSize));

test('글자 크기를 바꿔도 읽던 글자가 보이고, 새로고침해도 크기를 유지한다', async ({ page }) => {
  await open(page, unevenText);
  const initial = await fontSize(page);
  await showBars(page);
  await page.getByRole('slider').fill(String(Math.round((await total(page)) / 2)));
  const [letter] = await pageRange(page);
  const larger = page.getByRole('button', { name: '글자 크게' });
  for (let i = 0; i < 3; i++) {
    await larger.click();
    await expectVisible(page, letter);
  }
  const changed = await fontSize(page);
  expect(changed).toBeGreaterThan(initial);
  await page.reload();
  expect(await fontSize(page)).toBe(changed);
  await showBars(page);
  await page.getByRole('button', { name: '글자 작게' }).click();
  expect(await fontSize(page)).toBeLessThan(changed);
});

test('글자 크기는 최소와 최대에서 멈춘다', async ({ page }) => {
  for (const [name, limit] of [['글자 크게', 35], ['글자 작게', 13]]) {
    await showBars(page);
    const button = page.getByRole('button', { name });
    for (let i = 0; i < 20 && await button.isEnabled(); i++) await button.click();
    await expect(button).toBeDisabled();
    expect(await fontSize(page)).toBe(limit);
  }
});

test('저장된 글자 크기가 잘못됐으면 기본 크기를 쓴다', async ({ page }) => {
  await page.evaluate(() => localStorage.setItem('fontSize', '엉뚱한 값'));
  await page.reload();
  expect(await fontSize(page)).toBe(19);
});

test('줄 간격을 바꿔도 읽던 글자가 보이고, 새로고침해도 간격을 유지한다', async ({ page }) => {
  const ratio = () => page.locator('#book').evaluate((book) => {
    const { lineHeight, fontSize } = getComputedStyle(book);
    return Math.round(parseFloat(lineHeight) / parseFloat(fontSize) * 10) / 10;
  });
  await open(page, unevenText);
  await showBars(page);
  await page.getByRole('slider').fill(String(Math.round((await total(page)) / 2)));
  const [letter] = await pageRange(page);
  expect(await ratio()).toBe(1.8);
  const button = page.getByRole('button', { name: '줄 간격' });
  for (const expected of [2.1, 2.4, 1.5, 1.8, 2.1]) {
    await button.click();
    expect(await ratio()).toBe(expected);
    await expectVisible(page, letter);
  }
  await page.reload();
  expect(await ratio()).toBe(2.1);
});

test('좁은 화면에서도 위쪽 바의 버튼이 겹치거나 넘치지 않는다', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await open(page, longText);
  await showBars(page);
  const boxes = await page.locator('header .open, header button').evaluateAll((all) => all.map((element) => element.getBoundingClientRect()).map(({ left, right }) => ({ left, right })));
  for (let i = 1; i < boxes.length; i++) expect(boxes[i].left).toBeGreaterThanOrEqual(boxes[i - 1].right);
  expect(boxes.at(-1).right).toBeLessThanOrEqual(320);
});

test('아래 여백이 기기마다 달라도 쪽을 나누는 높이와 보이는 높이가 같다', async ({ page }) => {
  await open(page, longText);
  for (const bottom of ['12px', '24px']) {
    const [book, measure, gap] = await page.evaluate((bottom) => {
      document.documentElement.style.setProperty('--bottom', bottom);
      const box = (id) => document.getElementById(id).getBoundingClientRect();
      return [box('book').height, box('measure').height, innerHeight - box('book').bottom];
    }, bottom);
    expect(measure).toBe(book);
    expect(gap).toBe(parseFloat(bottom));
  }
});
