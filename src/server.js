#!/usr/bin/env node
// A zero-dependency HTTP service for fractal identicons.
//
//   GET /                      a tiny self-contained demo page
//   GET /avatar/<name>.png     a still 3D-fractal identicon for <name>
//   GET /avatar/<name>.apng    an animated (looping) identicon
//   GET /healthz               liveness
//
// Query params: ?size=256 (64–1024) · ?animated=1 · ?frames=36 (4–120) · ?fps=18 · ?aa=
//
// Renders across CPU cores via the worker pool. Output is deterministic, so
// responses carry a strong ETag + long immutable Cache-Control, and an in-memory
// cache (plus in-flight coalescing) makes repeats instant.
import http from "node:http";
import { pathToFileURL } from "node:url";
import { RenderPool } from "./pool.js";
import { encodePNG } from "./png.js";
import { encodeAPNG } from "./apng.js";
import { PERIOD } from "./scenes.js";
import { deriveIdenticonParams } from "./identicon.js";

const CACHE_MAX = 512;
const STILL_TIME = 0.6; // a flattering default camera angle

const clampInt = (v, dflt, lo, hi) => {
  const n = parseInt(v, 10);
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : dflt;
};

function send(res, status, type, body, headers = {}) {
  res.writeHead(status, { "Content-Type": type, ...headers });
  res.end(body);
}

export function createServer({ threads } = {}) {
  const pool = new RenderPool(threads);
  const cache = new Map();
  const inflight = new Map();

  function getOrRender(key, fn) {
    if (cache.has(key)) return Promise.resolve(cache.get(key));
    if (inflight.has(key)) return inflight.get(key);
    const p = fn()
      .then((buf) => {
        cache.set(key, buf);
        inflight.delete(key);
        if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value); // evict oldest
        return buf;
      })
      .catch((e) => {
        inflight.delete(key);
        throw e;
      });
    inflight.set(key, p);
    return p;
  }

  async function renderAvatar(kind, params, size, frames, fps, aa) {
    const spec = { kind: "identicon", params };
    if (kind === "animated") {
      const out = [];
      for (let i = 0; i < frames; i++) {
        const t = (i / frames) * PERIOD; // one period → seamless loop
        out.push(await pool.renderFrame(spec, size, size, t, { aa, bounces: 1, charAspect: 1 }));
      }
      return encodeAPNG(size, size, out, { fps });
    }
    const rgb = await pool.renderFrame(spec, size, size, STILL_TIME, { aa, bounces: 1, charAspect: 1 });
    return encodePNG(size, size, rgb);
  }

  async function handleAvatar(req, res, url) {
    let raw = decodeURIComponent(url.pathname.slice("/avatar/".length));
    let kind = "still";
    if (raw.endsWith(".apng")) {
      kind = "animated";
      raw = raw.slice(0, -5);
    } else if (raw.endsWith(".png")) {
      raw = raw.slice(0, -4);
    } else {
      return send(res, 400, "text/plain", "use /avatar/<name>.png (still) or /avatar/<name>.apng (animated)\n");
    }
    if (!raw) return send(res, 400, "text/plain", "empty name\n");
    if (url.searchParams.get("animated") === "1") kind = "animated";

    const size = clampInt(url.searchParams.get("size"), 256, 64, 1024);
    const frames = clampInt(url.searchParams.get("frames"), 36, 4, 120);
    const fps = clampInt(url.searchParams.get("fps"), 18, 1, 60);
    const aa = clampInt(url.searchParams.get("aa"), kind === "animated" ? 1 : 2, 1, 3);

    const params = deriveIdenticonParams(raw);
    const etag = `"${params.hashHex.slice(0, 20)}-${kind}-${size}-${frames}-${aa}"`;
    if (req.headers["if-none-match"] === etag) {
      res.writeHead(304, { ETag: etag });
      return res.end();
    }

    const key = `${kind}|${size}|${frames}|${fps}|${aa}|${params.hashHex}`;
    const buf = await getOrRender(key, () => renderAvatar(kind, params, size, frames, fps, aa));
    send(res, 200, "image/png", buf, {
      "Content-Length": buf.length,
      "Cache-Control": "public, max-age=31536000, immutable",
      ETag: etag,
      "X-Lumen-Hash": params.hashHex,
    });
  }

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, "http://lumen.local");
      if (req.method !== "GET") return send(res, 405, "text/plain", "method not allowed\n");
      if (url.pathname === "/healthz") return send(res, 200, "text/plain", "ok\n");
      if (url.pathname === "/") return send(res, 200, "text/html; charset=utf-8", INDEX_HTML);
      if (url.pathname === "/favicon.ico") return send(res, 200, "image/png", await getOrRender("favicon", () => renderAvatar("still", deriveIdenticonParams("lumen"), 64, 1, 1, 2)));
      if (url.pathname.startsWith("/avatar/")) return await handleAvatar(req, res, url);
      send(res, 404, "text/plain", "not found\n");
    } catch (err) {
      send(res, 500, "text/plain", `render error: ${err && err.message ? err.message : err}\n`);
    }
  });

  const close = async () => {
    await new Promise((r) => server.close(r));
    await pool.close();
  };

  return { server, pool, close };
}

const INDEX_HTML = `<!doctype html><html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>lumen · fractal identicons</title>
<style>
  :root{color-scheme:dark}
  body{margin:0;min-height:100vh;display:grid;place-items:center;font:16px/1.5 system-ui,sans-serif;
       background:#0b0e16;color:#e7e9f0}
  .card{width:min(92vw,420px);text-align:center;padding:28px}
  h1{font-weight:650;letter-spacing:.2px;margin:.2em 0}
  p.sub{color:#8b90a3;margin-top:0}
  img{width:300px;height:300px;border-radius:18px;background:#151a26;box-shadow:0 12px 40px #0008}
  input,label{font:inherit}
  input[type=text]{width:100%;box-sizing:border-box;margin-top:14px;padding:11px 14px;border-radius:12px;
       border:1px solid #2a3146;background:#121726;color:#e7e9f0;text-align:center}
  .row{display:flex;gap:14px;justify-content:center;align-items:center;margin-top:12px;color:#8b90a3;font-size:14px}
  code{background:#151a26;padding:2px 7px;border-radius:7px;color:#aeb6cc}
  a{color:#7aa2ff}
</style></head><body>
<div class="card">
  <h1>fractal identicons</h1>
  <p class="sub">a unique, deterministic 3D fractal for any string</p>
  <img id="img" alt="identicon"/>
  <input id="name" type="text" value="sonny" autocomplete="off" spellcheck="false" aria-label="name"/>
  <div class="row">
    <label><input type="checkbox" id="anim"> animate</label>
    <span>size <input id="size" type="range" min="128" max="512" step="32" value="300" style="vertical-align:middle"></span>
  </div>
  <p class="sub" style="margin-top:14px;font-size:13px"><code id="url"></code></p>
  <p class="sub" style="font-size:12px">powered by <a href="https://nodejs.org">node</a> · zero dependencies</p>
</div>
<script>
  const img=document.getElementById("img"),name=document.getElementById("name"),
        anim=document.getElementById("anim"),size=document.getElementById("size"),urlEl=document.getElementById("url");
  let timer;
  function update(){
    const s=size.value, ext=anim.checked?"apng":"png";
    const path="/avatar/"+encodeURIComponent(name.value||"lumen")+"."+ext+"?size="+s;
    img.src=path; img.style.width=img.style.height=Math.min(s,360)+"px"; urlEl.textContent=path;
  }
  const deb=()=>{clearTimeout(timer);timer=setTimeout(update,250)};
  name.addEventListener("input",deb); size.addEventListener("input",deb); anim.addEventListener("change",update);
  update();
</script></body></html>`;

function main() {
  const port = parseInt(process.env.PORT, 10) || 8787;
  const { server, close } = createServer();
  server.listen(port, () => {
    process.stdout.write(`lumen identicon service on http://localhost:${port}  (try /avatar/sonny.png)\n`);
  });
  const bye = async () => {
    await close();
    process.exit(0);
  };
  process.on("SIGINT", bye);
  process.on("SIGTERM", bye);
}

if (import.meta.url === pathToFileURL(process.argv[1] || "").href) main();
