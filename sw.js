/* IRON LOG · Service Worker
   目标：装到主屏后能离线打开，且改版时不会卡在旧缓存。
   - 页面导航：网络优先，失败回落缓存
   - 静态资源：缓存优先，后台顺手更新
   - 缓存键去掉查询串（index.html 里用 ?v=N 破缓存，两者不能打架） */

const CACHE = 'ironlog-site-v13';
const SHELL = [
  './index.html',
  './manifest.webmanifest',
  './icon-192.png',
  './icon-512.png'
];

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(CACHE)
      .then(c => c.addAll(SHELL))
      .then(() => self.skipWaiting())
      .catch(() => self.skipWaiting())
  );
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== location.origin) return;

  // 统一去掉查询串作为缓存键
  const key = url.origin + url.pathname;

  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req)
        .then(res => {
          /* 托管方报错/链接过期（4xx、5xx）时不能让用户看到错误页：
             手里这个图标里可能存着全部记录，页面打不开就等于数据被锁死。
             这里回落到上次缓存的页面，让应用照常启动，能导出就能迁走。 */
          if (!res || res.status >= 400) {
            return caches.match(key)
              .then(hit => hit || caches.match('./index.html'))
              .then(saved => saved || res);
          }
          const copy = res.clone();
          caches.open(CACHE).then(c => c.put(key, copy));
          return res;
        })
        .catch(() => caches.match(key).then(hit => hit || caches.match('./index.html')))
    );
    return;
  }

  // 静态资源：先给缓存，同时后台拉新版（下次打开即生效，不会卡在旧版）
  e.respondWith(
    caches.match(key).then(hit => {
      const fresh = fetch(req).then(res => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then(c => c.put(key, copy));
        }
        return res;
      }).catch(() => hit);
      return hit || fresh;
    })
  );
});
