#!/usr/bin/env python3
"""Local dev server for the Cronus worker (no wrangler/node needed).

Mimics cloudflare/cronus/worker.js on http://localhost:8000/:
  * serves the static files (loader, game/, sw.js) with COOP/COEP headers,
    so the game is cross-origin isolated on localhost (localhost is a
    secure context, no service-worker trick needed)
  * /pak and /game/cronus.pak          -> streamed from the GitHub release
  * /game/cronus-extra.pak, */dl/bedrock/* -> streamed from the CDN
  * Range: bytes=0-15 on the extra pak -> instant 206 stamp (same shortcut
    as the worker, no CDN round-trip)
  * /__cronus/out -> 204, /__cronus/dns/<name> -> DoH lookup,
    /__cronus/http/<url> -> simple forwarder

Run:   python3 serve.py        (then open http://localhost:8000/)
"""
import os
import shutil
import urllib.request

from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

PORT = 8000
ROOT = os.path.dirname(os.path.abspath(__file__))

PAK_URL = "https://github.com/BeaconLauncher/BeaconLauncher.github.io/releases/download/cronus-v1/cronus.pak"
EXTRA_URL = "https://cdn.eaglercraft.net/objects/dl/bedrock/cronus-extra-880faeed.pak"
EXTRA_STAMP = "f003498bdc08d0a6"
EXTRA_SIZE = 79242402


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    # ---- headers every response gets (same as the worker/_headers) ----
    def end_headers(self):
        self.send_header("Cross-Origin-Opener-Policy", "same-origin")
        self.send_header("Cross-Origin-Embedder-Policy", "require-corp")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Accept-Ranges", "bytes")
        super().end_headers()

    def do_OPTIONS(self):
        self.send_response(204)
        self.send_header("Access-Control-Allow-Methods", "GET, HEAD, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Range, Content-Type, x-cronus-session")
        super().end_headers()

    # ---- routing ----
    def do_GET(self):
        self.route()

    def do_HEAD(self):
        self.route()

    def do_POST(self):
        if "__cronus/out" in self.path:  # log reporting
            self.send_response(204)
            self.end_headers()
            return
        self.send_error(404)

    def route(self):
        p = self.path.split("?")[0]
        if "__cronus/" in p:
            return self.relay()
        if p in ("/pak", "/game/cronus.pak"):
            return self.stream_pak(PAK_URL)
        if p == "/game/cronus-extra.pak" or "/dl/bedrock/" in p:
            return self.stream_pak(EXTRA_URL, extra=True)
        if self.command == "GET":
            return super().do_GET()
        self.send_response(200)
        self.end_headers()

    # ---- __cronus relay (best effort, same as the worker) ----
    def relay(self):
        p = self.path
        if "__cronus/out" in p:
            self.send_response(204)
            self.end_headers()
            return
        if "__cronus/dns/" in p:
            name = p.split("__cronus/dns/", 1)[1].split("?")[0]
            try:
                req = urllib.request.Request(
                    "https://dns.google/resolve?name=" + name + "&type=A",
                    headers={"User-Agent": "cronus-local/1.0"})
                import json
                data = json.load(urllib.request.urlopen(req, timeout=10))
                a = next((x["data"] for x in data.get("Answer", []) if x["type"] == 1), "0.0.0.0")
                body, code = a.encode(), 200
            except Exception as err:
                body, code = str(err).encode(), 502
            self.send_response(code)
            self.send_header("Content-Type", "text/plain")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        if "__cronus/http/" in p:
            target = p.split("__cronus/http/", 1)[1].split("?")[0]
            from urllib.parse import unquote
            target = unquote(target)
            if not target.startswith("http"):
                self.send_response(400)
                self.end_headers()
                return
            try:
                up = urllib.request.urlopen(urllib.request.Request(
                    target, headers={"User-Agent": "cronus-local/1.0"}), timeout=20)
                body = up.read()
                self.send_response(up.status)
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)
            except Exception as err:
                self.send_error(502, str(err))
            return
        self.send_error(404)

    # ---- pak proxy with Range passthrough ----
    def stream_pak(self, upstream_url, extra=False):
        rng = (self.headers.get("Range") or "").replace(" ", "")
        if extra and rng == "bytes=0-15":
            # boot stamp probe: answer from the constant, like the worker
            self.send_response(206)
            self.send_header("Content-Type", "application/octet-stream")
            self.send_header("Content-Range", "bytes 0-15/%d" % EXTRA_SIZE)
            self.send_header("Content-Length", "16")
            self.send_header("Cache-Control", "public, max-age=86400")
            self.end_headers()
            if self.command != "HEAD":
                self.wfile.write(EXTRA_STAMP.encode())
            return
        headers = {"User-Agent": "BeaconLauncher-Cronus/1.0"}
        if rng:
            headers["Range"] = rng
        try:
            up = urllib.request.urlopen(urllib.request.Request(upstream_url, headers=headers), timeout=30)
        except Exception as err:
            self.send_error(502, "pak upstream failed: %s" % err)
            return
        self.send_response(up.status)
        for h in ("Content-Length", "Content-Range"):
            v = up.headers.get(h)
            if v:
                self.send_header(h, v)
        self.send_header("Content-Type", "application/octet-stream")
        self.send_header("Cache-Control", "public, max-age=86400")
        self.end_headers()
        if self.command != "HEAD":
            try:
                shutil.copyfileobj(up, self.wfile, 64 * 1024)
            except (ConnectionAbortedError, BrokenPipeError):
                pass  # the game seeks around and may abort mid-stream
        up.close()

    def log_message(self, fmt, *args):
        print("[%s] %s" % (self.log_date_time_string(), fmt % args))


if __name__ == "__main__":
    print("Cronus local dev server on http://localhost:%d/  (Ctrl+C to stop)" % PORT)
    ThreadingHTTPServer(("127.0.0.1", PORT), Handler).serve_forever()
