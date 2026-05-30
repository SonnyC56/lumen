// Minimal 3D vector math. Plain {x,y,z} objects + pure functions — no classes,
// no dependencies. Everything the raymarcher needs.

/** @typedef {{x:number,y:number,z:number}} Vec3 */

/** @returns {Vec3} */
export const vec = (x = 0, y = 0, z = 0) => ({ x, y, z });

export const add = (a, b) => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
export const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
export const mul = (a, s) => ({ x: a.x * s, y: a.y * s, z: a.z * s });
export const mulv = (a, b) => ({ x: a.x * b.x, y: a.y * b.y, z: a.z * b.z });
export const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
export const cross = (a, b) => ({
  x: a.y * b.z - a.z * b.y,
  y: a.z * b.x - a.x * b.z,
  z: a.x * b.y - a.y * b.x,
});
export const len = (a) => Math.sqrt(dot(a, a));
export const normalize = (a) => {
  const l = len(a);
  return l > 1e-12 ? mul(a, 1 / l) : vec(0, 0, 0);
};
export const mix = (a, b, t) => ({
  x: a.x + (b.x - a.x) * t,
  y: a.y + (b.y - a.y) * t,
  z: a.z + (b.z - a.z) * t,
});
export const absv = (a) => ({ x: Math.abs(a.x), y: Math.abs(a.y), z: Math.abs(a.z) });
export const maxs = (a, s) => ({ x: Math.max(a.x, s), y: Math.max(a.y, s), z: Math.max(a.z, s) });
export const clamp01 = (a) => ({
  x: Math.min(1, Math.max(0, a.x)),
  y: Math.min(1, Math.max(0, a.y)),
  z: Math.min(1, Math.max(0, a.z)),
});
/** Reflect incident vector `i` about normal `n`. */
export const reflect = (i, n) => sub(i, mul(n, 2 * dot(i, n)));

/** Rotate a point around the Y axis by `a` radians. */
export const rotateY = (p, a) => {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return { x: c * p.x + s * p.z, y: p.y, z: -s * p.x + c * p.z };
};

/** Rotate a point around the X axis by `a` radians. */
export const rotateX = (p, a) => {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return { x: p.x, y: c * p.y - s * p.z, z: s * p.y + c * p.z };
};
