import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clampPage, firstIndex, letterAt, letterOf, pageCount, percentAt, positionAt } from '../src/paging.js';

test('마지막 페이지 뒤에는 간격이 없어도 페이지 수를 맞게 센다', () => {
  // 폭 300 페이지 3개 + 간격 40 두 개
  assert.equal(pageCount(980, 300, 40), 3);
  assert.equal(pageCount(300, 300, 40), 1);
});

test('페이지는 처음과 끝을 벗어나지 않는다', () => {
  assert.equal(clampPage(-1, 10), 0);
  assert.equal(clampPage(10, 10), 9);
  assert.equal(clampPage(4, 10), 4);
});

test('조건을 처음 만족하는 위치를 찾고, 없으면 길이를 돌려준다', () => {
  assert.equal(firstIndex(10, (i) => i >= 7), 7);
  assert.equal(firstIndex(10, () => true), 0);
  assert.equal(firstIndex(10, () => false), 10);
});

// 문단 길이가 10, 30, 60인 책의 문단별 시작 위치와 끝
const starts = [0, 10, 40, 100];

test('글자 위치를 책 전체에 대한 비율로 나타낸다', () => {
  assert.equal(percentAt(starts, { paragraph: 0, index: 0 }), '0.0');
  assert.equal(percentAt(starts, { paragraph: 1, index: 5 }), '15.0');
  assert.equal(percentAt([0, 3000], { paragraph: 0, index: 1000 }), '33.4'); // 올려야 다시 넣었을 때 앞 쪽으로 가지 않는다.
});

test('긴 책은 한 자리로는 몇 쪽씩 건너뛰므로 두 자리까지 나타낸다', () => {
  assert.equal(percentAt([0, 2_000_000], { paragraph: 0, index: 864_300 }), '43.22');
});

test('비율에서 글자를 찾고, 범위를 넘으면 처음이나 마지막 글자다', () => {
  assert.deepEqual(letterAt(starts, 0), { paragraph: 0, index: 0 });
  assert.deepEqual(letterAt(starts, 10), { paragraph: 1, index: 0 });
  assert.deepEqual(letterAt(starts, 39.9), { paragraph: 1, index: 29 });
  assert.deepEqual(letterAt(starts, 100), { paragraph: 2, index: 59 });
  assert.deepEqual(letterAt(starts, 250), { paragraph: 2, index: 59 });
});

test('나타낸 비율로 돌아가면 그 글자이거나 바로 뒤 0.1% 안이다', () => {
  const book = [0, 777, 5000, 123_457];
  for (let offset = 0; offset < 123_457; offset += 997) {
    const letter = letterAt(book, offset / 123_457 * 100 + 1e-9);
    const back = letterAt(book, Number(percentAt(book, letter)));
    const distance = book[back.paragraph] + back.index - book[letter.paragraph] - letter.index;
    assert.ok(distance >= 0 && distance <= 124, `${offset}: ${distance}`);
  }
});

test('책 처음부터 센 글자 수로 문단과 그 안의 위치를 찾는다', () => {
  assert.deepEqual(positionAt(starts, 0), { paragraph: 0, index: 0 });
  assert.deepEqual(positionAt(starts, 45), { paragraph: 2, index: 5 });
  assert.deepEqual(positionAt(starts, 500), { paragraph: 2, index: 59 });
  assert.equal(letterOf(starts, { paragraph: 2, index: 5 }), 45);
});
