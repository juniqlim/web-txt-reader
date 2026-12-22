// 마지막 페이지 뒤에는 간격이 없으므로 간격 하나를 더해 나눈다.
export const pageCount = (scrollWidth, pageWidth, gap) =>
  Math.max(1, Math.round((scrollWidth + gap) / (pageWidth + gap)));

export const clampPage = (page, total) => Math.min(Math.max(page, 0), total - 1);

// 0..length에서 조건이 처음 참이 되는 위치를 이진 탐색한다. 한번 참이면 뒤로도 참이어야 한다.
export function firstIndex(length, matches) {
  let low = 0;
  let high = length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (matches(middle)) high = middle;
    else low = middle + 1;
  }
  return low;
}

// 글자 크기나 기기가 달라도 같은 자리를 가리키도록 쪽이 아닌 글자 수로 비율을 낸다.
// starts는 문단마다 앞에 있는 글자 수이고, 마지막 값은 책 전체의 글자 수다.
export function percentAt(starts, { paragraph, index }) {
  const total = starts.at(-1);
  const scale = total > 300_000 ? 100 : 10;
  const percent = (starts[paragraph] + index) * 100 * scale / total;
  return (Math.ceil(percent) / scale).toFixed(scale === 100 ? 2 : 1); // 내리면 그 비율로 돌아왔을 때 앞 쪽으로 간다.
}

export const letterAt = (starts, percent) => positionAt(starts, Math.floor(percent * starts.at(-1) / 100));

// 책 처음부터 센 글자 수와 { 문단, 문단 안의 위치 }를 오간다.
export function positionAt(starts, letter) {
  const offset = Math.min(letter, starts.at(-1) - 1);
  const paragraph = firstIndex(starts.length - 1, (i) => starts[i + 1] > offset);
  return { paragraph, index: offset - starts[paragraph] };
}

export const letterOf = (starts, { paragraph, index }) => starts[paragraph] + index;
