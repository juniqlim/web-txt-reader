// PDF에서 뽑은 줄을 문단으로 되돌린다. PDF에는 문단이 없고 글자의 위치만 있다.

// pdf.js의 글자 조각 → 줄 { text, left, right, y, size }
export function toLines(items) {
  const lines = [];
  let line = null;
  const flush = () => {
    if (line?.text.trim()) {
      const { text, left, right, y, size } = line;
      lines.push({ text: text.trim(), left, right, y, size });
    }
    line = null;
  };
  for (const { str, transform, width, height, hasEOL } of items) {
    if (str.trim()) {
      const [left, y] = transform.slice(4);
      line ??= { text: '', left, right: left, y, size: 0, longest: 0 };
      line.left = Math.min(line.left, left);
      line.right = Math.max(line.right, left + width);
      // 첫 글자만 크게 쓴 줄도 있으므로 가장 긴 조각의 크기를 따른다.
      if (str.length > line.longest) Object.assign(line, { size: height, longest: str.length });
    }
    if (line) line.text += str;
    if (hasEOL) flush();
  }
  flush();
  return lines;
}

const EDGE_LINES = 2; // 위아래에서 머리말·꼬리말일 수 있는 줄 수
const REPEATS = 3; // 이만큼 되풀이되면 머리말로 본다.

// 쪽마다 숫자만 다른 머리말을 같은 것으로 본다. OCR은 띄어쓰기가 들쭉날쭉해 공백도 뺀다.
const headerKey = ({ text }) => text.replace(/\s/g, '').replace(/\d+/g, '#');
const isPageNumber = ({ text }) =>
  (/^[\divxlc\s\-–|·.]+$/i.test(text) && text.length <= 8) || /^\d+\s*\||\|\s*\d+$/.test(text);

function removeHeaders(pages) {
  const edges = pages.map((lines) => {
    const byHeight = [...lines].sort((a, b) => b.y - a.y);
    return new Set([...byHeight.slice(0, EDGE_LINES), ...byHeight.slice(-EDGE_LINES)]);
  });
  const counts = new Map();
  for (const edge of edges) {
    for (const key of new Set([...edge].map(headerKey))) counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return pages.map((lines, i) => lines.filter((line) =>
    !edges[i].has(line) || !(isPageNumber(line) || counts.get(headerKey(line)) >= REPEATS)));
}

const quantile = (values, ratio) => [...values].sort((a, b) => a - b)[Math.floor((values.length - 1) * ratio)];

// 줄마다 자기가 속한 단의 왼쪽·오른쪽 끝과 줄 간격을 붙인다. 위로 올라가면 새 단이다.
function withColumns(lines) {
  const columns = [];
  lines.forEach((line, i) => {
    if (i === 0 || line.y > lines[i - 1].y + line.size) columns.push([]);
    columns.at(-1).push(line);
  });
  return columns.flatMap((column) => {
    const left = quantile(column.map((line) => line.left), 0.25);
    const right = quantile(column.map((line) => line.right), 0.9);
    const gaps = column.slice(1).map((line, i) => column[i].y - line.y).filter((gap) => gap > 0);
    const spacing = gaps.length ? quantile(gaps, 0.5) : Infinity;
    return column.map((line, i) => ({ ...line, column: { left, right, spacing }, gap: i ? column[i - 1].y - line.y : 0 }));
  });
}

const BULLET = /^[•·●■◦▪‣]/;

function startsParagraph(line, previous) {
  if (BULLET.test(line.text)) return true;
  if (Math.abs(line.size - previous.size) > previous.size * 0.2) return true;
  if (/^[a-z]/.test(line.text) && /[a-z,-]$/i.test(previous.text)) return false; // 영어 문장이 이어지는 중
  if (line.gap > line.column.spacing * 1.5) return true;
  const isFull = previous.column.right - previous.right < line.size;
  // OCR은 마침표를 자주 빠뜨리므로 "다"와 "요"로 끝나도 문장이 끝난 것으로 본다.
  if (isFull && HANGUL.test(line.text[0]) && !/[\d.?!:;”"’')\]다요]$/.test(previous.text) && line.gap <= line.column.spacing * 1.5) return false;
  const indent = line.left - line.column.left;
  if (!BULLET.test(previous.text) && indent > line.size * 0.7 && indent < line.size * 5 && previous.left - previous.column.left < line.size * 0.7) return true;
  // 다음 줄의 첫 단어가 들어갈 자리가 남았는데도 줄을 바꿨으면 문단이 끝난 것이다.
  const letterWidth = (line.right - line.left) / line.text.length;
  const firstWord = line.text.split(/\s/, 1)[0].length * letterWidth;
  return previous.column.right - previous.right > firstWord + line.size;
}

// 받침 ㄹ로 끝나면(갈, 읽을, 빼앗길) 대개 뒷말을 꾸미며 끝난 단어다.
const endsWithRieul = (word) => (word.charCodeAt(word.length - 1) - 0xac00) % 28 === 8;
const HANGUL = /[가-힣]/;
const bare = (word) => word.replace(/[^가-힣]/g, '');

// 줄 끝에서 단어가 잘렸는지는 PDF에 적혀 있지 않다. 같은 책의 줄 가운데에 나온 단어를 보고 짐작한다.
function createJoiner(lines) {
  const words = new Set(lines.flatMap(({ text }) => text.split(/\s+/).slice(1, -1).map(bare)));
  return (before, after) => {
    if (/[a-z]-$/i.test(before) && /^[a-z]/.test(after)) return before.slice(0, -1) + after;
    const last = before.slice(before.lastIndexOf(' ') + 1);
    const [first] = after.split(' ', 1);
    if (!HANGUL.test(last.at(-1)) || !HANGUL.test(first[0])) return `${before} ${after}`;
    const joined = words.has(bare(last + first));
    const complete = words.has(bare(last)) || endsWithRieul(last) || /[를은는이가의에로과와도고며서면지게한된인던다]$/.test(last);
    return joined || !complete ? before + after : `${before} ${after}`;
  };
}

// 쪽마다의 줄 → 문단을 줄바꿈으로 나눈 글
export function linesToText(pages) {
  const lines = removeHeaders(pages).flatMap(withColumns);
  const join = createJoiner(lines);
  const paragraphs = [];
  lines.forEach((line, i) => {
    if (i === 0 || startsParagraph(line, lines[i - 1])) paragraphs.push(line.text);
    else paragraphs.push(join(paragraphs.pop(), line.text));
  });
  return paragraphs.join('\n');
}
