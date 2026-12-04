// Minimal COI service worker so the launcher page itself becomes
// cross-origin isolated (COOP + COEP). That lets the self-hosted Cronus
// worker (which sends its own COOP/COEP) run in an iframe with
// SharedArrayBuffer available.
//
// It ONLY rewrites navigation responses for "/" and "/index.html".
// Every other request (all /mc/ games, assets, downloads) passes through
// completely untouched.

self.addEventListener("install", (event) => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.mode !== "navigate") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname !== "/" && url.pathname !== "/index.html") return;

  event.respondWith((async () => {
    const res = await fetch(req);
    const buf = await res.arrayBuffer();
    const headers = new Headers(res.headers);
    headers.set("Cross-Origin-Opener-Policy", "same-origin");
    headers.set("Cross-Origin-Embedder-Policy", "require-corp");
    return new Response(buf, {
      status: res.status,
      statusText: res.statusText,
      headers: headers,
    });
  })());
});
