// 앱 파일만 담아 두어 연결이 없어도 앱이 뜨게 한다. 여는 책은 서버로 가지 않으므로 여기서 다루지 않는다.
const CACHE = 'web-txt-reader';
const SHELL = ['./', 'manifest.json', 'icons/180.png', 'src/style.css', 'src/app.js', 'src/text.js', 'src/paging.js', 'src/search.js', 'src/storage.js', 'src/pdf.js', 'src/pdf-text.js', 'src/sync.js', 'src/auth.js'];

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL)));
});

self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

// 파일 이름에 버전이 없으므로, 새 파일과 옛 파일이 섞이지 않게 연결되어 있으면 항상 최신을 받는다.
self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const response = await fetch(request.url, { cache: 'no-cache' });
      if (response.ok) event.waitUntil(cache.put(request.url, response.clone()));
      return response;
    } catch (error) {
      const saved = await cache.match(request.url, { ignoreSearch: true });
      if (saved) return saved;
      throw error;
    }
  })());
});
