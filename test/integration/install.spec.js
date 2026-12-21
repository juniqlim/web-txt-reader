import { test, expect } from '@playwright/test';

test('홈 화면에 앱으로 설치할 정보와 아이콘이 있다', async ({ page, request }) => {
  await page.goto('/');
  const manifestUrl = await page.locator('link[rel=manifest]').evaluate((link) => link.href);
  const manifest = await (await request.get(manifestUrl)).json();
  expect(manifest.display).toBe('standalone');
  const appleTitle = await page.locator('meta[name=apple-mobile-web-app-title]').getAttribute('content');
  expect([await page.title(), appleTitle, manifest.name, manifest.short_name]).toEqual(Array(4).fill('Reader'));
  const touchIcon = await page.locator('link[rel=apple-touch-icon]').evaluate((link) => link.href);
  for (const url of [touchIcon, ...manifest.icons.map((icon) => new URL(icon.src, manifestUrl).href)]) {
    expect((await request.get(url)).headers()['content-type']).toBe('image/png');
  }
});

test('연결이 없어도 앱이 뜨고 파일을 연다', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'Playwright는 서비스 워커의 오프라인 흉내를 Chromium에서만 지원한다.');
  await page.goto('/');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await context.setOffline(true);
  await page.reload();
  await page.locator('#file').setInputFiles({ name: 'a.txt', mimeType: 'text/plain', buffer: Buffer.from('본문') });
  await expect(page.locator('#book p')).toHaveText('본문');
});

// iOS 26부터 홈 화면 앱의 위쪽을 흐리게 덮는다. 맨 위에 폭이 꽉 차고 10px보다 두꺼운 불투명 고정 요소가 있으면 덮지 않는다.
test('홈 화면 앱의 위쪽이 흐려지지 않게 맨 위 색을 알린다', async ({ page }) => {
  await page.goto('/');
  for (let i = 0; i < 2; i++) {
    const edge = await page.evaluate(() => {
      const element = document.querySelector('#edge');
      const { top, width, height } = element.getBoundingClientRect();
      const { position, pointerEvents, backgroundColor } = getComputedStyle(element);
      return { top, full: width === innerWidth, thick: height > 10, position, pointerEvents, same: backgroundColor === getComputedStyle(document.body).backgroundColor };
    });
    expect(edge).toEqual({ top: 0, full: true, thick: true, position: 'fixed', pointerEvents: 'none', same: true });
    await page.locator('#theme').click();
  }
});
