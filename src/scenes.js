// The scene gallery. Each scene exposes:
//   camera(t)            -> { ro, target, focal }
//   map(p, t)            -> { d, mat }     signed distance + material id
//   material(p, n, mat, t) -> { albedo, reflect, specStr, specPow }
// Motion is periodic over PERIOD seconds so animated-PNG loops are seamless.
import { vec, sub, mul, add, normalize, rotateX, rotateY, mix } from "./vec3.js";
import { plane, sphere, opSmoothUnion, roundBox, repeat } from "./sdf.js";
import { mandelbulb } from "./fractal.js";
import { buildIdenticonScene } from "./identicon.js";

export const PERIOD = Math.PI * 2; // one full loop, in seconds

// Inigo-Quilez cosine palette: smooth, controllable rainbows.
const TAU = Math.PI * 2;
const palette = (t, a, b, c, d) =>
  vec(
    a.x + b.x * Math.cos(TAU * (c.x * t + d.x)),
    a.y + b.y * Math.cos(TAU * (c.y * t + d.y)),
    a.z + b.z * Math.cos(TAU * (c.z * t + d.z))
  );

const checker = (p) => {
  const c = ((Math.floor(p.x) + Math.floor(p.z)) & 1) === 0 ? 0.34 : 0.16;
  return vec(c, c, c * 1.05);
};

export const MAT_GROUND = 0;
export const MAT_OBJ = 1;

// ─── Mandelbulb ─────────────────────────────────────────────────────────────
const FRACTAL_PALETTE = {
  a: vec(0.5, 0.5, 0.5),
  b: vec(0.5, 0.5, 0.5),
  c: vec(1.0, 1.0, 1.0),
  d: vec(0.0, 0.12, 0.22),
};
const bulbPower = (t) => 8 + 1.6 * Math.sin(t); // gently morphs, seamless over 2π

const mandelbulbScene = {
  name: "mandelbulb",
  camera(t) {
    const az = t; // one full orbit per loop
    const r = 2.7;
    return {
      ro: vec(Math.sin(az) * r, 0.55 + 0.45 * Math.sin(t * 1) * 0, Math.cos(az) * r),
      target: vec(0, 0, 0),
      focal: 1.9,
    };
  },
  map(p, t) {
    const dBulb = mandelbulb(p, { power: bulbPower(t), iterations: 8 }).d;
    const dGround = plane(p, -1.18);
    return dGround < dBulb ? { d: dGround, mat: MAT_GROUND } : { d: dBulb, mat: MAT_OBJ };
  },
  material(p, n, mat, t) {
    if (mat === MAT_GROUND) {
      // dark mirror pool that catches the fractal's reflection
      return { albedo: vec(0.05, 0.06, 0.08), reflect: 0.55, specStr: 0.4, specPow: 96 };
    }
    const trap = mandelbulb(p, { power: bulbPower(t), iterations: 8 }).trap;
    const albedo = palette(trap * 2.1 + 0.15, FRACTAL_PALETTE.a, FRACTAL_PALETTE.b, FRACTAL_PALETTE.c, FRACTAL_PALETTE.d);
    return { albedo, reflect: 0.12, specStr: 0.7, specPow: 48 };
  },
  background(rd) {
    const up = Math.max(0, rd.y * 0.5 + 0.5);
    return mix(vec(0.02, 0.02, 0.04), vec(0.05, 0.07, 0.14), Math.pow(up, 0.6));
  },
};

// ─── Tetrahedral "jack" metaball ─────────────────────────────────────────────
const TETRA = [vec(1, 1, 1), vec(1, -1, -1), vec(-1, 1, -1), vec(-1, -1, 1)].map(normalize);

const jackScene = {
  name: "jack",
  camera(t) {
    const az = t * 0.5;
    return { ro: vec(Math.sin(az) * 4.3, 1.5, Math.cos(az) * 4.3), target: vec(0, 0.1, 0), focal: 1.7 };
  },
  map(p, t) {
    const dGround = plane(p, -1.2);
    let local = sub(p, vec(0, 0.3, 0));
    local = rotateY(rotateX(local, t * 0.5 + 0.3), t);
    let d = sphere(local, 0.55);
    const reach = 0.72 + 0.12 * Math.sin(t);
    for (const dir of TETRA) d = opSmoothUnion(d, sphere(sub(local, mul(dir, reach)), 0.34), 0.32);
    return dGround < d ? { d: dGround, mat: MAT_GROUND } : { d, mat: MAT_OBJ };
  },
  material(p, n, mat) {
    if (mat === MAT_GROUND) return { albedo: checker(p), reflect: 0.28, specStr: 0.2, specPow: 32 };
    return { albedo: vec(0.95, 0.42, 0.16), reflect: 0.1, specStr: 0.8, specPow: 52 };
  },
};

// ─── Infinite forest of columns ──────────────────────────────────────────────
const columnsScene = {
  name: "columns",
  camera(t) {
    const az = t * 0.5;
    return { ro: vec(Math.sin(az) * 5.0, 1.2, Math.cos(az) * 5.0), target: vec(0, 0.6, 0), focal: 1.6 };
  },
  map(p) {
    const dGround = plane(p, -1.2);
    const q = vec(repeat(p.x, 2.4), p.y, repeat(p.z, 2.4));
    const dCol = roundBox(sub(q, vec(0, 0.1, 0)), vec(0.32, 1.5, 0.32), 0.12);
    return dGround < dCol ? { d: dGround, mat: MAT_GROUND } : { d: dCol, mat: MAT_OBJ };
  },
  material(p, n, mat) {
    if (mat === MAT_GROUND) return { albedo: vec(0.07, 0.08, 0.10), reflect: 0.45, specStr: 0.3, specPow: 64 };
    return { albedo: vec(0.62, 0.60, 0.55), reflect: 0.06, specStr: 0.3, specPow: 24 };
  },
};

const SCENES = {
  mandelbulb: mandelbulbScene,
  jack: jackScene,
  columns: columnsScene,
};

export const sceneNames = () => Object.keys(SCENES);

export function getScene(name) {
  const scene = SCENES[name];
  if (!scene) {
    throw new Error(`unknown scene "${name}" — choose from: ${sceneNames().join(", ")}`);
  }
  return scene;
}

/**
 * Resolve a scene spec to a scene object. A spec is either a gallery name
 * (string) or a plain-data descriptor like { kind: "identicon", params }. Specs
 * are plain data so they can cross the worker_threads boundary — the scene's
 * functions are reconstructed inside whichever thread renders it.
 */
export function resolveScene(spec) {
  if (typeof spec === "string") return getScene(spec);
  if (spec && spec.kind === "identicon") return buildIdenticonScene(spec.params);
  if (spec && typeof spec.name === "string") return getScene(spec.name);
  throw new Error("resolveScene: invalid scene spec");
}
