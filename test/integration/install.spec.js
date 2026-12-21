import { test, expect } from '@playwright/test';

test('홈 화면에 앱으로 설치할 정보와 아이콘이 있다', async ({ page, request }) => {
  await page.goto('/');
  const manifestUrl = await page.locator('link[rel=manifest]').evaluate((link) => link.href);
  const manifest = await (await request.get(manifestUrl)).json();
  expect(manifest.display).toBe('standalone');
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
