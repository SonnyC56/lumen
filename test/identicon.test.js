import { test } from "node:test";
import assert from "node:assert/strict";
import { vec } from "../src/vec3.js";
import { deriveIdenticonParams, buildIdenticonScene } from "../src/identicon.js";
import { resolveScene } from "../src/scenes.js";

test("identicon params are deterministic for the same input", () => {
  const a = deriveIdenticonParams("alice@example.com");
  const b = deriveIdenticonParams("alice@example.com");
  assert.deepEqual(a, b);
  assert.equal(a.hashHex.length, 64); // sha-256
});

test("different inputs give different fractals", () => {
  const a = deriveIdenticonParams("alice");
  const b = deriveIdenticonParams("bob");
  assert.notEqual(a.hashHex, b.hashHex);
  // c, power, or palette must differ (overwhelmingly likely all do)
  const differs =
    a.power !== b.power ||
    a.c.x !== b.c.x || a.c.y !== b.c.y || a.c.z !== b.c.z ||
    a.palettePhase.x !== b.palettePhase.x;
  assert.ok(differs);
});

test("params stay within the bounds that keep the fractal on screen", () => {
  for (const s of ["", "x", "a-much-longer-identicon-seed-string-🦊", "12345"]) {
    const p = deriveIdenticonParams(s);
    for (const k of ["x", "y", "z"]) assert.ok(Math.abs(p.c[k]) <= 0.78, `c.${k} bounded`);
    assert.ok(p.power >= 5 && p.power <= 9, "power in [5,9]");
    for (const k of ["x", "y", "z"]) assert.ok(p.palettePhase[k] >= 0 && p.palettePhase[k] <= 1);
  }
});

test("buildIdenticonScene yields a renderable scene", () => {
  const scene = buildIdenticonScene(deriveIdenticonParams("hello"));
  const cam = scene.camera(0.5);
  assert.ok(cam.ro && cam.target && Number.isFinite(cam.focal));
  const hit = scene.map(vec(0, 3, 0), 0);
  assert.ok(Number.isFinite(hit.d) && (hit.mat === 0 || hit.mat === 1));
  const m = scene.material(vec(0.3, 0.2, 0.1), vec(0, 1, 0), 1, 0);
  assert.ok(m.albedo && Number.isFinite(m.reflect) && Number.isFinite(m.specPow));
});

test("resolveScene handles both names and identicon specs", () => {
  assert.equal(resolveScene("jack").name, "jack");
  const params = deriveIdenticonParams("zed");
  assert.equal(resolveScene({ kind: "identicon", params }).name, "identicon");
  assert.throws(() => resolveScene({ kind: "nope" }), /invalid scene spec/);
});
