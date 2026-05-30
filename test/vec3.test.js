import { test } from "node:test";
import assert from "node:assert/strict";
import {
  vec, add, sub, mul, dot, cross, len, normalize, mix, reflect, rotateY,
} from "../src/vec3.js";

const close = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;

test("add / sub / mul", () => {
  assert.deepEqual(add(vec(1, 2, 3), vec(4, 5, 6)), vec(5, 7, 9));
  assert.deepEqual(sub(vec(4, 5, 6), vec(1, 2, 3)), vec(3, 3, 3));
  assert.deepEqual(mul(vec(1, -2, 3), 2), vec(2, -4, 6));
});

test("dot / length", () => {
  assert.equal(dot(vec(1, 2, 3), vec(4, 5, 6)), 32);
  assert.equal(len(vec(3, 4, 0)), 5);
});

test("cross is perpendicular to its inputs", () => {
  const a = vec(1, 0, 0);
  const b = vec(0, 1, 0);
  const c = cross(a, b);
  assert.deepEqual(c, vec(0, 0, 1));
  assert.ok(close(dot(c, a), 0));
  assert.ok(close(dot(c, b), 0));
});

test("normalize yields a unit vector", () => {
  assert.ok(close(len(normalize(vec(3, 4, 12))), 1));
  // zero vector normalizes to zero, not NaN
  assert.deepEqual(normalize(vec(0, 0, 0)), vec(0, 0, 0));
});

test("mix interpolates endpoints", () => {
  assert.deepEqual(mix(vec(0, 0, 0), vec(10, 20, 30), 0.5), vec(5, 10, 15));
  assert.deepEqual(mix(vec(1, 2, 3), vec(9, 9, 9), 0), vec(1, 2, 3));
});

test("reflect off a flat normal flips the perpendicular component", () => {
  const r = reflect(vec(1, -1, 0), vec(0, 1, 0));
  assert.ok(close(r.x, 1) && close(r.y, 1) && close(r.z, 0));
});

test("rotateY by 90deg maps +x to -z", () => {
  const r = rotateY(vec(1, 0, 0), Math.PI / 2);
  assert.ok(close(r.x, 0) && close(r.y, 0) && close(r.z, -1, 1e-9));
});
