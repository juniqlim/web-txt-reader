// 줄바꿈을 이어 붙이며 띄어쓰기가 사라진 책도 있어, 띄어쓰기는 가리지 않고 찾는다.
export function findAll(paragraphs, query, limit = Infinity) {
  const letters = [...query.replace(/\s+/g, '')];
  if (!letters.length) return [];
  const pattern = new RegExp(letters.map((letter) => letter.replace(/[\\^$.*+?()[\]{}|/]/, '\\$&')).join('\\s*'), 'giu');
  const found = [];
  for (const [paragraph, text] of paragraphs.entries()) {
    for (const { index, 0: { length } } of text.matchAll(pattern)) {
      found.push({ paragraph, index, length });
      if (found.length === limit) return found;
    }
  }
  return found;
}

const BEFORE = 15;
const AFTER = 60;

// 결과 목록에 보여줄, 찾은 말과 그 앞뒤
export function excerpt(text, { index, length }) {
  const start = Math.max(0, index - BEFORE);
  const end = index + length + AFTER;
  return {
    before: (start > 0 ? '…' : '') + text.slice(start, index),
    match: text.slice(index, index + length),
    after: text.slice(index + length, end) + (end < text.length ? '…' : ''),
  };
}
