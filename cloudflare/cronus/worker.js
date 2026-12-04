const PAK_URL = "https://github.com/BeaconLauncher/BeaconLauncher.github.io/releases/download/cronus-v1/cronus.pak";
const EXTRA_URL = "https://cdn.eaglercraft.net/objects/dl/bedrock/cronus-extra-880faeed.pak";

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
        "Access-Control-Allow-Headers": "Range",
        "Access-Control-Max-Age": "86400"
      }});
    }
    const p = new URL(request.url).pathname;
    if (p === "/pak" || p === "/game/cronus.pak") return proxy(request, PAK_URL);
    if (p === "/game/cronus-extra.pak" || p.startsWith("/dl/bedrock/")) {
      if (!EXTRA_URL) return new Response("cronus-extra.pak is not hosted yet", { status: 404 });
      return proxy(request, EXTRA_URL);
    }
    return env.ASSETS.fetch(request);
  }
};

async function proxy(request, target) {
  const headers = { "User-Agent": "BeaconLauncher-Cronus/1.0" };
  const range = request.headers.get("Range");
  if (range) headers.Range = range;
  let upstream;
  try {
    upstream = await fetch(target, { headers });
  } catch (err) {
    return new Response("Pak upstream fetch failed: " + err, { status: 502 });
  }
  if (upstream.status !== 200 && upstream.status !== 206) {
    return new Response("Pak upstream error: HTTP " + upstream.status, { status: 502 });
  }
  const h = new Headers(upstream.headers);
  h.set("Content-Type", "application/octet-stream");
  h.set("Access-Control-Allow-Origin", "*");
  h.set("Cross-Origin-Resource-Policy", "cross-origin");
  h.set("Accept-Ranges", "bytes");
  h.delete("Content-Disposition");
  h.delete("Content-Encoding");
  return new Response(upstream.body, { status: upstream.status, headers: h });
}
