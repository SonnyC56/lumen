import { test } from "node:test";
import assert from "node:assert/strict";
import { vec } from "../src/vec3.js";
import { mandelbulb } from "../src/fractal.js";

test("mandelbulb returns a finite distance + a bounded orbit trap", () => {
  for (const p of [vec(2, 0, 0), vec(0, 0, 0), vec(1.2, 0.3, -0.4), vec(0.5, 0.5, 0.5)]) {
    const r = mandelbulb(p);
    assert.ok(Number.isFinite(r.d), `d finite at ${JSON.stringify(p)}`);
    assert.ok(r.trap >= 0 && r.trap <= 1, "trap in [0,1]");
  }
});

test("points far outside report a positive distance", () => {
  assert.ok(mandelbulb(vec(3, 0, 0)).d > 0);
  assert.ok(mandelbulb(vec(0, 4, 0)).d > 0);
});

test("the estimate is a lower bound (never overshoots the surface)", () => {
  // Sphere-trace toward the fractal; the DE must not step us through it.
  let p = vec(2.5, 0, 0);
  const dir = vec(-1, 0, 0);
  let minSeen = Infinity;
  for (let i = 0; i < 200; i++) {
    const d = mandelbulb(p).d;
    minSeen = Math.min(minSeen, d);
    if (d < 1e-4) break;
    p = vec(p.x + dir.x * d, p.y + dir.y * d, p.z + dir.z * d);
  }
  // We should converge to (not tunnel past) the surface.
  assert.ok(minSeen >= -1e-3, "distance estimate stayed non-negative");
  assert.ok(p.x > -2, "ray did not blow past the fractal");
});

test("the power parameter changes the shape", () => {
  const a = mandelbulb(vec(1.1, 0, 0), { power: 8 }).d;
  const b = mandelbulb(vec(1.1, 0, 0), { power: 4 }).d;
  assert.notEqual(a, b);
});
