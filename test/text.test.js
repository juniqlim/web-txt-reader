import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decodeText, toParagraphs } from '../src/text.js';

const bytes = (...b) => new Uint8Array(b);

test('UTF-8 파일을 그대로 읽는다', () => {
  assert.equal(decodeText(new TextEncoder().encode('한글')), '한글');
});

test('UTF-8 BOM을 제거한다', () => {
  assert.equal(decodeText(bytes(0xef, 0xbb, 0xbf, 0x41)), 'A');
});

test('UTF-8이 아니면 EUC-KR(CP949)로 읽는다', () => {
  assert.equal(decodeText(bytes(0xc7, 0xd1, 0xb1, 0xdb)), '한글');
});

// CP949 확장 한글(예: 똠)은 Node의 euc-kr 디코더가 지원하지 않아 브라우저 통합 테스트에서 검증한다.

test('UTF-16LE BOM 파일을 읽는다', () => {
  assert.equal(decodeText(bytes(0xff, 0xfe, 0x5c, 0xd5)), '한');
});

test('들여쓰기된 줄이 문단을 시작하고, 나머지 줄은 앞 줄에 붙인다', () => {
  const text = '  허공을 가르는 칼날은 밤하늘을 찬\r\n란히 물들인다.\r\n  두 자루의 검이\r\n춤춘다.\r\n';
  assert.deepEqual(toParagraphs(text), ['허공을 가르는 칼날은 밤하늘을 찬란히 물들인다.', '두 자루의 검이춤춘다.']);
});

test('줄 끝 공백은 유지해 단어 사이를 띄운다', () => {
  assert.deepEqual(toParagraphs('  검을 겨루는 \n두 사람'), ['검을 겨루는 두 사람']);
});

test('연속 공백은 하나로 줄인다', () => {
  assert.deepEqual(toParagraphs('  한 줄기  번갯불'), ['한 줄기 번갯불']);
});

test('빈 줄은 문단을 끝낸다', () => {
  assert.deepEqual(toParagraphs('  제목\n\n\n  본문\n이어짐'), ['제목', '본문이어짐']);
});

test('들여쓰기가 거의 없는 파일은 줄마다 문단으로 본다', () => {
  assert.deepEqual(toParagraphs('첫 문단입니다.\n둘째 문단입니다.\n\n셋째'), ['첫 문단입니다.', '둘째 문단입니다.', '셋째']);
});
