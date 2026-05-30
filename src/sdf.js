// Signed distance functions and combinators. Each returns the signed distance
// from point `p` to the surface (negative inside).
import { absv, len, maxs, sub, vec } from "./vec3.js";

export const sphere = (p, r) => len(p) - r;

export const plane = (p, height) => p.y - height;

export const box = (p, b) => {
  const q = sub(absv(p), b);
  const outside = len(maxs(q, 0));
  const inside = Math.min(Math.max(q.x, Math.max(q.y, q.z)), 0);
  return outside + inside;
};

// Distance to a torus of major radius t.x and tube radius t.y, lying in the XZ plane.
export const torus = (p, t) => {
  const q = vec(Math.hypot(p.x, p.z) - t.x, p.y, 0);
  return Math.hypot(q.x, q.y) - t.y;
};

// Rounded box: a box of half-extents `b` with corner radius `r`.
export const roundBox = (p, b, r) => {
  const q = sub(absv(p), b);
  return len(maxs(q, 0)) + Math.min(Math.max(q.x, Math.max(q.y, q.z)), 0) - r;
};

// Infinite cylinder along the Y axis.
export const cylinderY = (p, r) => Math.hypot(p.x, p.z) - r;

// Fold a coordinate into a repeating cell of size `c` (centered) — tiles the
// scene to infinity for free.
export const repeat = (x, c) => x - c * Math.round(x / c);

export const opUnion = (a, b) => Math.min(a, b);
export const opSubtract = (a, b) => Math.max(-a, b);
export const opIntersect = (a, b) => Math.max(a, b);

// Smooth (polynomial) union — blends two surfaces with a rounded seam of size k.
// This is what gives the scene its organic "metaball" look.
export const opSmoothUnion = (a, b, k) => {
  const h = Math.min(Math.max(0.5 + (0.5 * (b - a)) / k, 0), 1);
  return mixn(b, a, h) - k * h * (1 - h);
};

const mixn = (a, b, t) => a + (b - a) * t;
