import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clampPage, pageCount, firstIndex } from '../src/paging.js';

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
