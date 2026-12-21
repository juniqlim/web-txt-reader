// 화면에 보이는 "지금 쪽 / 전체 쪽"
export const status = (page) => page.evaluate(() =>
  `${document.querySelector('#jump').value} ${document.querySelector('#total').textContent}`);
