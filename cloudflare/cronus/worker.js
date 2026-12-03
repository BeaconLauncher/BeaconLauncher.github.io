export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/pak") {
      const upstream = await fetch(
        "https://github.com/BeaconLauncher/BeaconLauncher.github.io/releases/download/cronus-v1/cronus.pak",
        { headers: { "User-Agent": "BeaconLauncher-Cronus/1.0" } }
      );
      if (!upstream.ok) {
        return new Response("Pak upstream error: HTTP " + upstream.status, { status: 502 });
      }
      const headers = new Headers(upstream.headers);
      headers.set("Content-Type", "application/octet-stream");
      headers.set("Access-Control-Allow-Origin", "*");
      headers.delete("Content-Disposition");
      headers.delete("Content-Encoding");
      return new Response(upstream.body, { status: 200, headers });
    }
    return env.ASSETS.fetch(request);
  }
};
