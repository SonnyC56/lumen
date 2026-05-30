// Fractal identicons: a deterministic, one-of-a-kind 3D fractal "fingerprint"
// for any string. We hash the input (SHA-256, a Node built-in) and read bytes
// out of the digest to seed a Juliabulb — its constant `c`, its power, a color
// palette, and the camera. Same string → same fractal, forever; different
// strings → visibly different shapes and colors.
//
// Unlike conventional identicons (2D pixel sprites / geometric tiles / RandomArt),
// this is a distance-estimated 3D fractal, rendered with lighting + reflections
// and exportable as a seamless looping animation.
import { createHash } from "node:crypto";
import { vec } from "./vec3.js";
import { plane } from "./sdf.js";
import { juliabulb } from "./fractal.js";

const TAU = Math.PI * 2;
const palette = (t, a, b, c, d) =>
  vec(
    a.x + b.x * Math.cos(TAU * (c.x * t + d.x)),
    a.y + b.y * Math.cos(TAU * (c.y * t + d.y)),
    a.z + b.z * Math.cos(TAU * (c.z * t + d.z))
  );

const MAT_GROUND = 0;
const MAT_OBJ = 1;

/**
 * Derive deterministic fractal parameters from a string.
 * @param {string} input
 */
export function deriveIdenticonParams(input) {
  const hash = createHash("sha256").update(String(input)).digest(); // 32 bytes
  const u = (i) => hash[i] / 255; // 0..1
  const s = (i) => u(i) * 2 - 1; // -1..1

  return {
    input: String(input),
    hashHex: hash.toString("hex"),
    // Bounded so the Juliabulb stays a connected, on-screen body.
    c: vec(s(0) * 0.78, s(1) * 0.78, s(2) * 0.78),
    power: 5 + Math.floor(u(3) * 5), // 5..9
    palettePhase: vec(u(4), u(5), u(6)),
    azimuth0: u(7) * TAU,
    tilt: s(8) * 0.5,
  };
}

const PAL_A = vec(0.5, 0.5, 0.5);
const PAL_B = vec(0.5, 0.5, 0.5);
const PAL_C = vec(1.0, 1.0, 1.0);

/**
 * Build a render-able scene from identicon params. The fractal SHAPE is fixed
 * per string (so the identity is stable and recognizable); only the camera
 * orbits over the loop, so animated exports spin a constant fingerprint.
 */
export function buildIdenticonScene(params) {
  const { c, power, palettePhase, azimuth0, tilt } = params;
  const julOpts = { power, iterations: 10 };

  return {
    name: "identicon",
    camera(t) {
      const az = azimuth0 + t; // one full orbit per loop
      const r = 2.6;
      return { ro: vec(Math.sin(az) * r, 0.8 + tilt, Math.cos(az) * r), target: vec(0, 0, 0), focal: 1.95 };
    },
    map(p) {
      const dF = juliabulb(p, c, julOpts).d;
      const dG = plane(p, -1.25);
      return dG < dF ? { d: dG, mat: MAT_GROUND } : { d: dF, mat: MAT_OBJ };
    },
    material(p, n, mat) {
      if (mat === MAT_GROUND) {
        return { albedo: vec(0.04, 0.05, 0.07), reflect: 0.5, specStr: 0.3, specPow: 96 };
      }
      const trap = juliabulb(p, c, julOpts).trap;
      return { albedo: palette(trap * 2.2 + 0.1, PAL_A, PAL_B, PAL_C, palettePhase), reflect: 0.12, specStr: 0.7, specPow: 48 };
    },
    background(rd) {
      const up = Math.max(0, rd.y * 0.5 + 0.5);
      return vec(0.02 + 0.03 * up, 0.02 + 0.04 * up, 0.04 + 0.1 * up);
    },
  };
}
