import { test } from 'node:test';
import assert from 'node:assert/strict';
import { linesToText, toLines } from '../src/pdf-text.js';

// 글자 크기 10, 한 글자 폭 10, 줄 간격 15인 쪽을 만든다. 줄은 문자열이거나 { text, ...덮어쓸 값 }이다.
const page = (...lines) => {
  let y = 700;
  return lines.map((line) => {
    const given = typeof line === 'string' ? { text: line } : line;
    y = given.y ?? y - 15;
    const left = given.left ?? 100;
    return { size: 10, right: left + given.text.length * 10, ...given, left, y };
  });
};
const paragraphs = (...pages) => linesToText(pages).split('\n');
const full = '가나다라 마바사아 자차카타 파를'; // 단의 끝까지 찬 줄

test('글자 조각을 줄로 묶는다', () => {
  const item = (str, x, y, hasEOL = false) => ({ str, transform: [10, 0, 0, 10, x, y], width: str.length * 10, height: 10, hasEOL });
  assert.deepEqual(toLines([item('한 ', 100, 700), item('줄', 120, 700, true), item('', 0, 0, true), item('다음', 100, 685)]), [
    { text: '한 줄', left: 100, right: 130, y: 700, size: 10 },
    { text: '다음', left: 100, right: 120, y: 685, size: 10 },
  ]);
});

test('단 끝까지 찬 줄은 다음 줄과 잇고, 일찍 끝난 줄에서 문단을 나눈다', () => {
  assert.deepEqual(paragraphs(page(`${full}.`, '끝난다.', `${full}.`)), [`${full}. 끝난다.`, `${full}.`]);
});

test('들여 쓴 줄과 글머리표에서 문단을 시작한다', () => {
  assert.deepEqual(paragraphs(page(full + '.', { text: full, left: 120 }, full)).length, 2);
  assert.deepEqual(paragraphs(page(full + '.', '• ' + full, full + '.')).length, 2);
});

test('글머리표 줄에서 내어 쓴 다음 줄은 같은 문단이다', () => {
  const hanging = { text: full.slice(2), left: 120 };
  assert.deepEqual(paragraphs(page(full, `• ${full.slice(2)}`, hanging, `• ${full.slice(2)}`, full, full)).length, 3);
});

test('문장 중간에 소문자로 이어지는 영어 줄은 위치가 어긋나도 잇는다', () => {
  assert.deepEqual(paragraphs(page({ text: 'many books discuss debug-', left: 60 }, { text: 'ging techniques', left: 120, right: 200 },
    { text: 'and the fix', right: 350 }, 'x'.repeat(25))).slice(0, 1), [`many books discuss debugging techniques and the fix ${'x'.repeat(25)}`]);
});

test('첫 글자만 큰 줄도 본문 크기로 본다', () => {
  const item = (str, size, hasEOL = false) => ({ str, transform: [size, 0, 0, size, 100, 700], width: str.length * size, height: size, hasEOL });
  assert.equal(toLines([item('M', 40), item('any books and articles', 10, true)])[0].size, 10);
});

test('글자 크기가 달라지거나 줄 사이가 벌어지면 문단을 나눈다', () => {
  assert.equal(paragraphs(page({ text: full, size: 16 }, full, full)).length, 2);
  assert.equal(paragraphs(page(full, full, { text: full, y: 600 }, full)).length, 2);
});

test('하이픈으로 잘린 영어 단어를 붙이고, 나머지 영어 줄은 띄운다', () => {
  const column = (text) => ({ text, right: 300 });
  assert.deepEqual(paragraphs(page(column('the called-object’s re-'), column('sponsibility, not yours. For'), column('you to make'))),
    ['the called-object’s responsibility, not yours. For you to make']);
});

test('한글 단어가 줄 끝에서 잘렸으면 붙이고, 아니면 띄운다', () => {
  // 책의 다른 곳에 "적용된다"가 온전히 나오므로 "적용/된다"는 한 단어다.
  const column = (text) => ({ text, right: 300 });
  assert.deepEqual(paragraphs(page(column('여기에도 똑같이 적용된다 그리고 이메일에도 적용'), column('된다 이메일은 계약을'), column('상의하고 논쟁한다'))),
    ['여기에도 똑같이 적용된다 그리고 이메일에도 적용된다 이메일은 계약을 상의하고 논쟁한다']);
});

test('쪽이나 단이 바뀌어도 문장이 이어지면 잇는다', () => {
  assert.deepEqual(paragraphs(page(full, full), page(full, '끝.')), [`${full} ${full} ${full} 끝.`]);
  const right = { left: 400 };
  assert.deepEqual(paragraphs(page(full, full, { text: full, ...right, y: 685 }, { text: '끝.', ...right })), [`${full} ${full} ${full} 끝.`]);
});

test('여러 쪽에 되풀이되는 머리말과 쪽 번호를 지운다', () => {
  const pages = ['봄', '여름', '가을', '겨울'].map((season, n) =>
    page(`${n * 2} | 책 제목`, { text: `${season} ${full}`, y: 650 }, { text: `${n}`, y: 50 }));
  const text = linesToText(pages);
  assert.ok(!text.includes('책 제목'));
  assert.deepEqual(text.match(/봄|여름|가을|겨울/g), ['봄', '여름', '가을', '겨울']);
  assert.ok(!/(^|\s)\d(\s|$)/.test(text));
});

test('되풀이되지 않는 첫 줄은 지우지 않는다', () => {
  assert.ok(linesToText([page('1장 시작', full), page('다른 첫 줄', full)]).includes('1장 시작'));
});

test('문장이 끝나지 않은 채 단 끝까지 찬 줄은 다음 줄을 들여 썼어도 잇는다', () => {
  const indented = { text: '이어지는 글이다.', left: 120 };
  assert.equal(paragraphs(page(full, full, indented)).length, 1);
  assert.equal(paragraphs(page(full, `${full.slice(0, -1)}.`, indented)).length, 2);
});

test('세로줄로 쪽 번호를 나눈 머리말은 한 번만 나와도 지운다', () => {
  assert.equal(linesToText([page('확산과 미래 | 485', full), page('486 | 8장', full)]), `${full} ${full}`);
  assert.ok(linesToText([page(full, 'a | b', full, full, full)]).includes('a | b'));
});

test('단을 꽉 채운 영어 소제목과 쪽 번호로 끝나는 목차 줄은 다음 줄과 잇지 않는다', () => {
  const at = (text, left) => ({ text, left, right: 300 });
  assert.equal(paragraphs(page(at('The Good Idea of Demeter', 100), at('The more objects you talk to', 120), at('the greater your risk', 100))).length, 2);
  assert.equal(paragraphs(page(at('첫째 이야기를 시작하며 28', 100), at('둘째 이야기를 마치며 31', 120))).length, 2);
});
