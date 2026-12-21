import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clampPage, pageCount, remapPage } from '../src/paging.js';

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

test('화면 크기가 바뀌어 페이지 수가 달라져도 읽던 비율을 유지한다', () => {
  assert.equal(remapPage(50, 100, 200), 100);
  assert.equal(remapPage(0, 100, 200), 0);
  assert.equal(remapPage(99, 100, 10), 9);
});
