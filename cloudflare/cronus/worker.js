const PAK_URL = "https://github.com/BeaconLauncher/BeaconLauncher.github.io/releases/download/cronus-v1/cronus.pak";
const EXTRA_URL = "https://cdn.eaglercraft.net/objects/dl/bedrock/cronus-extra-880faeed.pak";
// The game probes bytes 0-15 of the extra pak on every boot to validate the
// build stamp (checkExtra). The stamp is plain ASCII text equal to the
// expected version string, so answer it from a constant instead of paying a
// round-trip to cdn.eaglercraft.net on each launch.
const EXTRA_STAMP = "f003498bdc08d0a6";
const EXTRA_SIZE = 79242402;

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "GET, HEAD, POST, OPTIONS",
        "Access-Control-Allow-Headers": "Range, Content-Type, x-cronus-session",
        "Access-Control-Max-Age": "86400"
      }});
    }
    const url = new URL(request.url);
    const p = url.pathname;

    // Cronus network relay: <base>__cronus/{http,dns,out}
    const ci = p.indexOf("__cronus/");
    if (ci >= 0) return relay(request, p.slice(ci + "__cronus/".length));

    if (p === "/pak" || p === "/game/cronus.pak") return proxy(request, PAK_URL);
    if (p === "/game/cronus-extra.pak" || p.startsWith("/dl/bedrock/")) {
      if ((request.headers.get("Range") || "").replace(/\s/g, "") === "bytes=0-15") {
        return new Response(EXTRA_STAMP, { status: 206, headers: {
          ...CORS,
          "Content-Type": "application/octet-stream",
          "Content-Range": `bytes 0-15/${EXTRA_SIZE}`,
          "Content-Length": "16",
          "Accept-Ranges": "bytes",
          "Cache-Control": "public, max-age=86400"
        }});
      }
      return proxy(request, EXTRA_URL);
    }
    return env.ASSETS.fetch(request);
  }
};

const CORS = { "Access-Control-Allow-Origin": "*" };

async function relay(request, sub) {
  const kind = sub.split("/")[0];
  const rest = sub.slice(kind.length + 1);
  if (kind === "out") return new Response(null, { status: 204, headers: CORS });
  if (kind === "dns") return resolveDns(rest);
  if (kind === "http") return forwardHttp(request, rest);
  return new Response("Unknown relay path: " + kind, { status: 404, headers: CORS });
}

async function resolveDns(name) {
  name = decodeURIComponent(name);
  if (name.startsWith("dns/")) name = name.slice(4);
  try {
    const res = await fetch("https://dns.google/resolve?name=" + encodeURIComponent(name) + "&type=A");
    const data = await res.json();
    const a = (data.Answer || []).find(x => x.type === 1);
    if (a) return new Response(a.data, { status: 200, headers: { ...CORS, "Content-Type": "text/plain" } });
    return new Response("0.0.0.0", { status: 404, headers: CORS });
  } catch (err) {
    return new Response("DNS failed: " + err, { status: 502, headers: CORS });
  }
}

async function forwardHttp(request, target) {
  let t = target;
  try { t = decodeURIComponent(t); } catch {}
  if (!/^https?:\/\//i.test(t)) {
    const m = /^(GET|POST|HEAD|PUT|DELETE|PATCH)\/(.+)$/i.exec(t);
    if (m) t = m[2];
    if (!/^https?:\/\//i.test(t)) {
      t = /^[\w.-]+(\.\w+)+(:\d+)?(\/|$)/.test(t) ? "https://" + t : null;
    }
    if (!t) return new Response("Cannot parse relay target", { status: 400, headers: CORS });
  }
  const headers = new Headers();
  for (const [k, v] of request.headers) {
    const lk = k.toLowerCase();
    if (["host", "origin", "referer", "cookie", "range", "accept-encoding", "connection", "x-cronus-session"].includes(lk)) continue;
    headers.set(k, v);
  }
  let upstream;
  try {
    upstream = await fetch(t, {
      method: request.method === "HEAD" ? "HEAD" : request.method,
      headers,
      body: ["GET", "HEAD"].includes(request.method) ? undefined : request.body,
      redirect: "follow"
    });
  } catch (err) {
    return new Response("Relay fetch failed: " + err, { status: 502, headers: CORS });
  }
  const h = new Headers(upstream.headers);
  for (const [k, v] of Object.entries(CORS)) h.set(k, v);
  h.delete("Content-Encoding");
  h.delete("Content-Security-Policy");
  h.delete("X-Frame-Options");
  return new Response(upstream.body, { status: upstream.status, headers: h });
}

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
  h.set("Cache-Control", "public, max-age=86400");
  h.delete("Content-Disposition");
  h.delete("Content-Encoding");
  return new Response(upstream.body, { status: upstream.status, headers: h });
}
