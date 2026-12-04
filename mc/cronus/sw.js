const CACHE = "cronus-v1";
const PAK_KEY = "https://cronus.dutchducksdevelopment.workers.dev/pak";
const COI_HEADERS = [
  ["Cross-Origin-Embedder-Policy", "require-corp"],
  ["Cross-Origin-Opener-Policy", "same-origin"],
  ["Cross-Origin-Resource-Policy", "cross-origin"]
];

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("fetch", (event) => {
  const r = event.request;
  if (r.cache === "only-if-cached" && r.mode !== "same-origin") return;
  if (r.method !== "GET") return;
  event.respondWith((async () => {
    const url = new URL(r.url);
    if (url.pathname.endsWith("/cronus.pak")) {
      const cache = await caches.open(CACHE);
      const pak = await cache.match(PAK_KEY);
      if (pak) return pak;
      try {
        const upstream = await fetch(PAK_KEY);
        if (upstream.ok) {
          event.waitUntil(cache.put(PAK_KEY, upstream.clone()));
          return upstream;
        }
      } catch (err) {}
    }
    const cached = await caches.match(r);
    if (cached) return cached;
    let response;
    try {
      response = await fetch(r);
    } catch (err) {
      return new Response("Service worker fetch failed: " + err, { status: 502 });
    }
    if (response.status === 0 || response.type === "opaque") return response;
    const headers = new Headers(response.headers);
    for (const [name, value] of COI_HEADERS) headers.set(name, value);
    headers.delete("Content-Encoding");
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers: headers
    });
  })());
});
