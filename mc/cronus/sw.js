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
    if (/\.pak$/.test(url.pathname)) {
      try {
        return await fetch(r);
      } catch (err) {
        return new Response("Pak fetch failed: " + err, { status: 502 });
      }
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
