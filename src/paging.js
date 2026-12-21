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
