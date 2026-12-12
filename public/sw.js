const IMAGE_CACHE = 'kiosk-images-v1';
const MAX_CACHED_IMAGES = 300;

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET' || request.destination !== 'image') return;

  event.respondWith((async () => {
    const cache = await caches.open(IMAGE_CACHE);
    const cached = await cache.match(request);
    if (cached) return cached;

    try {
      const response = await fetch(request);
      if (response.ok || response.type === 'opaque') {
        try {
          await cache.put(request, response.clone());
          const keys = await cache.keys();
          const excess = keys.length - MAX_CACHED_IMAGES;
          if (excess > 0) {
            await Promise.all(keys.slice(0, excess).map((key) => cache.delete(key)));
          }
        } catch (_) {
          // A failed cache write should not prevent showing the downloaded image.
        }
      }
      return response;
    } catch (error) {
      const fallback = await cache.match(request);
      if (fallback) return fallback;
      throw error;
    }
  })());
});
