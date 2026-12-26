/* 心晴题库 · 离线缓存 Service Worker
   作用：联网打开过一次后，断网再次打开仍可刷题。
   说明：缓存名保持稳定，不再随题库更新改名，避免每次更新都清掉离线缓存；
        作答进度保存在 localStorage（另有一份镜像备份），不依赖此缓存。 */
if (typeof window === 'undefined') {
  var CACHE = 'xq-quiz-offline-v1';
  var BASE = new URL('./', self.location).href;

  self.addEventListener('install', function (event) {
    event.waitUntil(
      caches.open(CACHE).then(function (cache) {
        return fetch(BASE, { cache: 'reload' }).then(function (response) {
          if (response && response.ok) return cache.put(BASE, response);
        }).catch(function () {});
      }).then(function () {
        return self.skipWaiting();
      })
    );
  });

  self.addEventListener('activate', function (event) {
    event.waitUntil(
      caches.keys().then(function (keys) {
        return Promise.all(keys.map(function (key) {
          // 只清理早期按题量命名的旧缓存；稳定缓存保留，后续更新不会再被删除
          if (key !== CACHE && key.indexOf('xq-') === 0) return caches.delete(key);
          return null;
        }));
      }).then(function () {
        return self.clients.claim();
      })
    );
  });

  self.addEventListener('fetch', function (event) {
    var request = event.request;
    if (request.method !== 'GET') return;

    if (request.mode === 'navigate') {
      event.respondWith(
        fetch(request).then(function (response) {
          if (response && response.ok) {
            var copy = response.clone();
            caches.open(CACHE).then(function (cache) {
              cache.put(request, copy.clone()).catch(function () {});
              cache.put(BASE, copy).catch(function () {});
            });
          }
          return response;
        }).catch(function () {
          return caches.match(request).then(function (hit) {
            return hit || caches.match(BASE);
          });
        })
      );
      return;
    }

    event.respondWith(
      caches.match(request).then(function (hit) {
        return hit || fetch(request);
      })
    );
  });
}