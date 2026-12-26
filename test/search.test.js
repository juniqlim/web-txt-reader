import { test } from 'node:test';
import assert from 'node:assert/strict';
import { excerpt, findAll } from '../src/search.js';

test('책 전체에서 찾은 자리를 문단과 글자 위치로 알려준다', () => {
  assert.deepEqual(findAll(['검과 검', '없음', '명검'], '검'), [
    { paragraph: 0, index: 0, length: 1 },
    { paragraph: 0, index: 3, length: 1 },
    { paragraph: 2, index: 1, length: 1 },
  ]);
});

test('띄어쓰기가 달라도 찾고, 길이는 책에 있는 그대로다', () => {
  assert.deepEqual(findAll(['두 검이춤춘다', '검이 춤춘다'], '검이 춤'), [
    { paragraph: 0, index: 2, length: 3 },
    { paragraph: 1, index: 0, length: 4 },
  ]);
  assert.equal(findAll(['검이 춤춘다'], '검이춤').length, 1);
});

test('영문 대소문자를 가리지 않는다', () => {
  assert.equal(findAll(['Hello HELLO'], 'hello').length, 2);
});

test('특수문자도 글자 그대로 찾는다', () => {
  assert.deepEqual(findAll(['abc a.c (1-2)'], 'a.c'), [{ paragraph: 0, index: 4, length: 3 }]);
  for (const query of ['(', '[', '\\', '-', '/', '😀']) assert.equal(findAll([`가${query}나`], query).length, 1);
});

test('빈 검색어로는 아무것도 찾지 않는다', () => {
  assert.deepEqual(findAll(['가 나'], ''), []);
  assert.deepEqual(findAll(['가 나'], '  '), []);
});

test('limit까지만 찾는다', () => {
  assert.equal(findAll(['가가가', '가가'], '가', 4).length, 4);
});

test('찾은 글자의 앞뒤를 잘라 보여주고, 잘린 쪽에만 …를 붙인다', () => {
  const text = `${'앞'.repeat(50)}검${'뒤'.repeat(100)}`;
  assert.deepEqual(excerpt(text, { index: 50, length: 1 }), { before: `…${'앞'.repeat(15)}`, match: '검', after: `${'뒤'.repeat(60)}…` });
  assert.deepEqual(excerpt('명검이다', { index: 1, length: 1 }), { before: '명', match: '검', after: '이다' });
});
