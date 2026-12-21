// 화면에 보이는 "지금 쪽 / 전체 쪽"
export const status = (page) => page.evaluate(() =>
  `${document.querySelector('#jump').value} ${document.querySelector('#total').textContent}`);

// 책을 열면 숨는 위아래 바를 보이게 한다.
export const showBars = async (page) => {
  if (await page.locator('header').isHidden()) await page.keyboard.press('Escape');
};
