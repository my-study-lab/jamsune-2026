// 앱 파일을 기기에 저장해 두어 빠르게 열리고, 인터넷이 끊겨도 열리게 해요.
// 앱을 고친 뒤에는 아래 VERSION 숫자를 바꾸면 모든 기기에 '새 버전' 안내가 떠요.
const VERSION = 'v1.1.4';
const CACHE = 'jamsune-' + VERSION;
const FILES = [
  './', 'index.html', 'manifest.webmanifest', 'css/app.css',
  'js/app.js', 'js/config.js', 'js/state.js', 'js/store.js', 'js/util.js', 'js/model.js', 'js/data.js', 'js/render.js', 'js/books.js', 'js/scanner.js', 'js/timer.js',
  'js/views/home.js', 'js/views/record.js', 'js/views/write.js', 'js/views/view.js', 'js/views/shelf.js', 'js/views/stats.js', 'js/views/settings.js', 'js/views/print.js',
  'vendor/firebase.js', 'vendor/zxing.js', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png',
];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES))); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('jamsune-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('message', e => { if (e.data === 'skip') self.skipWaiting(); });
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return; // 데이터·도서 검색은 저장하지 않음
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(hit => hit || fetch(e.request).then(res => {
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
    return res;
  }).catch(() => caches.match('index.html'))));
});
