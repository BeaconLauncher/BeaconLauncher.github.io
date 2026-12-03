const CACHE = "cronus-v1";
const COI_HEADERS = [
  ["Cross-Origin-Embedder-Policy", "require-corp"],
  ["Cross-Origin-Opener-Policy", "same-origin"]
];

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  event.respondWith((async () => {
    const cached = await caches.match(request);
    if (cached) return cached;
    let response;
    try {
      response = await fetch(request);
    } catch (err) {
      return new Response("Service worker fetch failed: " + err, { status: 502 });
    }
    if (response.type === "opaque") return response;
    const headers = new Headers(response.headers);
    for (const [name, value] of COI_HEADERS) headers.set(name, value);
    headers.set("Cross-Origin-Resource-Policy", "cross-origin");
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers: headers
    });
  })());
});
