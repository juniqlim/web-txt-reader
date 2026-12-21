// 마지막 페이지 뒤에는 간격이 없으므로 간격 하나를 더해 나눈다.
export const pageCount = (scrollWidth, pageWidth, gap) =>
  Math.max(1, Math.round((scrollWidth + gap) / (pageWidth + gap)));

export const clampPage = (page, total) => Math.min(Math.max(page, 0), total - 1);

// 첫 페이지는 첫 페이지로, 마지막 페이지는 마지막 페이지로 대응시킨다.
export const remapPage = (page, oldTotal, newTotal) =>
  oldTotal <= 1 ? 0 : clampPage(Math.floor((page * (newTotal - 1)) / (oldTotal - 1)), newTotal);
