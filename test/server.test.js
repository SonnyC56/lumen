import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "../src/server.js";

// Single-threaded so the test never depends on spinning up worker threads.
const app = createServer({ threads: 1 });
let base;

before(async () => {
  await new Promise((r) => app.server.listen(0, r));
  base = `http://127.0.0.1:${app.server.address().port}`;
});
after(async () => {
  await app.close();
});

test("GET /healthz → ok", async () => {
  const res = await fetch(`${base}/healthz`);
  assert.equal(res.status, 200);
  assert.equal((await res.text()).trim(), "ok");
});

test("GET / serves the demo page", async () => {
  const res = await fetch(`${base}/`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-type"), /text\/html/);
  assert.match(await res.text(), /fractal identicons/);
});

test("GET /avatar/<name>.png returns a PNG with caching headers", async () => {
  const res = await fetch(`${base}/avatar/sonny.png?size=96`);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("content-type"), "image/png");
  assert.match(res.headers.get("cache-control"), /immutable/);
  const etag = res.headers.get("etag");
  assert.ok(etag && etag.length > 2);

  const bytes = Buffer.from(await res.arrayBuffer());
  assert.ok(bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])), "PNG signature");

  // Conditional GET with the ETag → 304 Not Modified.
  const res2 = await fetch(`${base}/avatar/sonny.png?size=96`, { headers: { "If-None-Match": etag } });
  assert.equal(res2.status, 304);
});

test("the same name renders byte-identical bytes (deterministic + cacheable)", async () => {
  const a = Buffer.from(await (await fetch(`${base}/avatar/zed.png?size=80`)).arrayBuffer());
  const b = Buffer.from(await (await fetch(`${base}/avatar/zed.png?size=80`)).arrayBuffer());
  assert.ok(a.equals(b));
});

test("animated avatars are valid APNGs (contain acTL)", async () => {
  const res = await fetch(`${base}/avatar/zed.apng?size=80&frames=4`);
  assert.equal(res.status, 200);
  const bytes = Buffer.from(await res.arrayBuffer());
  assert.ok(bytes.includes(Buffer.from("acTL", "ascii")), "has APNG control chunk");
});

test("unknown paths / bad extensions are handled", async () => {
  assert.equal((await fetch(`${base}/nope`)).status, 404);
  assert.equal((await fetch(`${base}/avatar/x.gif`)).status, 400);
});
