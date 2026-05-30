import { test } from "node:test";
import assert from "node:assert/strict";
import { vec } from "../src/vec3.js";
import { sphere, plane, box, torus, opUnion, opSubtract, opSmoothUnion } from "../src/sdf.js";
import { map, MAT_GROUND, MAT_BLOB } from "../src/scene.js";

const close = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;

test("sphere SDF: sign + magnitude", () => {
  assert.ok(close(sphere(vec(2, 0, 0), 1), 1)); // 1 unit outside
  assert.ok(close(sphere(vec(0, 0, 0), 1), -1)); // center is 1 inside
  assert.ok(close(sphere(vec(1, 0, 0), 1), 0)); // on the surface
});

test("plane SDF is signed height", () => {
  assert.equal(plane(vec(5, 2, -3), 0), 2);
  assert.equal(plane(vec(0, -1.2, 0), -1.2), 0);
});

test("box SDF is zero on a face and positive outside", () => {
  assert.ok(close(box(vec(1, 0, 0), vec(1, 1, 1)), 0));
  assert.ok(box(vec(3, 0, 0), vec(1, 1, 1)) > 0);
  assert.ok(box(vec(0, 0, 0), vec(1, 1, 1)) < 0);
});

test("torus SDF: zero on the tube surface", () => {
  // major 2, tube 0.5 → surface at radius 2 ± 0.5 in the XZ plane
  assert.ok(close(torus(vec(2.5, 0, 0), vec(2, 0.5)), 0));
  assert.ok(close(torus(vec(1.5, 0, 0), vec(2, 0.5)), 0));
  assert.ok(torus(vec(2, 0, 0), vec(2, 0.5)) < 0); // inside the tube
});

test("boolean combinators", () => {
  assert.equal(opUnion(3, -1), -1);
  assert.equal(opSubtract(1, 2), 2); // max(-1, 2)
  // smooth union never exceeds the plain min and stays continuous
  const a = 0.4;
  const b = 0.5;
  const s = opSmoothUnion(a, b, 0.3);
  assert.ok(s <= Math.min(a, b) + 1e-9);
});

test("scene map returns a finite distance + a known material", () => {
  const r = map(vec(0, 5, 0), 0.0);
  assert.ok(Number.isFinite(r.d));
  assert.ok(r.mat === MAT_GROUND || r.mat === MAT_BLOB);
  // far below the plane → ground material, large positive-ish distance handled
  assert.equal(map(vec(0, -5, 0), 0).mat, MAT_GROUND);
});
