// 바이트 → 문자열. BOM 우선, 그다음 엄격한 UTF-8, 실패하면 EUC-KR(브라우저 표준상 CP949 포함).
export function decodeText(bytes) {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes.subarray(2));
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes.subarray(2));
  try {
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: false }).decode(bytes);
  } catch {
    return new TextDecoder('euc-kr').decode(bytes);
  }
}

// 고정 폭으로 줄바꿈된 TXT를 문단 배열로 되돌린다.
// 들여쓰기가 충분히 있는 파일: 들여쓰기 줄이 문단 시작, 나머지는 앞 줄에 이어 붙임.
// 그렇지 않은 파일: 줄마다 문단.
const INDENT_RATIO = 0.05;

export function toParagraphs(text) {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const nonEmpty = lines.filter((l) => l.trim());
  const indented = nonEmpty.filter((l) => /^\s/.test(l)).length;
  const hardWrapped = indented > 0 && indented / nonEmpty.length >= INDENT_RATIO;

  const paragraphs = [];
  let current = null;
  const flush = () => {
    if (current !== null) paragraphs.push(current.replace(/\s+/g, ' ').trim());
    current = null;
  };

  for (const line of lines) {
    if (!line.trim()) { flush(); continue; }
    if (!hardWrapped || current === null || /^\s/.test(line)) {
      flush();
      current = line;
    } else {
      current += line;
    }
  }
  flush();
  return paragraphs;
}
