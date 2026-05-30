// The raymarcher: cast a ray per pixel, sphere-trace the scene SDF, then shade
// the hit with diffuse + specular + soft shadows + ambient occlusion, over a
// gradient sky. Returns a packed RGB buffer (Uint8Array, 3 bytes/pixel).
import {
  vec, add, sub, mul, dot, cross, normalize, mix, mulv,
} from "./vec3.js";
import { sdf, map, MAT_GROUND, MAT_BLOB } from "./scene.js";

const MAX_STEPS = 110;
const MAX_DIST = 32;
const SURF_EPS = 0.0015;

// Direction *towards* the key light.
const SUN = normalize(vec(0.75, 0.62, 0.45));

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));

// Sphere tracing: step along the ray by the distance to the nearest surface.
function raymarch(ro, rd, t) {
  let dist = 0.02;
  for (let i = 0; i < MAX_STEPS; i++) {
    const p = add(ro, mul(rd, dist));
    const d = sdf(p, t);
    if (d < SURF_EPS) return dist;
    dist += d;
    if (dist > MAX_DIST) break;
  }
  return -1;
}

// Surface normal via the gradient of the SDF (central differences).
function calcNormal(p, t) {
  const e = 0.0009;
  return normalize(
    vec(
      sdf(add(p, vec(e, 0, 0)), t) - sdf(sub(p, vec(e, 0, 0)), t),
      sdf(add(p, vec(0, e, 0)), t) - sdf(sub(p, vec(0, e, 0)), t),
      sdf(add(p, vec(0, 0, e)), t) - sdf(sub(p, vec(0, 0, e)), t)
    )
  );
}

// Penumbra-style soft shadow: march toward the light, tightening the shadow
// term by how closely the ray grazes other surfaces.
function softShadow(ro, rd, t) {
  let res = 1;
  let dist = 0.04;
  for (let i = 0; i < 40; i++) {
    const h = sdf(add(ro, mul(rd, dist)), t);
    if (h < 0.0009) return 0;
    res = Math.min(res, (14 * h) / dist);
    dist += clamp(h, 0.015, 0.4);
    if (dist > 14) break;
  }
  return clamp(res);
}

// Ambient occlusion: sample the SDF a few steps along the normal.
function ambientOcclusion(p, n, t) {
  let occ = 0;
  let sca = 1;
  for (let i = 0; i < 5; i++) {
    const h = 0.02 + 0.13 * i;
    occ += (h - sdf(add(p, mul(n, h)), t)) * sca;
    sca *= 0.78;
  }
  return clamp(1 - 1.6 * occ);
}

function albedo(matId, p) {
  if (matId === MAT_GROUND) {
    const c = ((Math.floor(p.x) + Math.floor(p.z)) & 1) === 0 ? 0.30 : 0.19;
    return vec(c, c, c * 1.08);
  }
  return vec(0.95, 0.42, 0.16); // warm metal-ish blob
}

function sky(rd) {
  const up = clamp(rd.y * 0.5 + 0.5);
  let col = mix(vec(0.62, 0.52, 0.42), vec(0.16, 0.28, 0.55), Math.pow(up, 0.7));
  const s = Math.max(0, dot(rd, SUN));
  col = add(col, mul(vec(1.0, 0.86, 0.62), 0.45 * Math.pow(s, 48) + 0.12 * Math.pow(s, 5)));
  return col;
}

function shade(ro, rd, t) {
  const dist = raymarch(ro, rd, t);
  if (dist < 0) return sky(rd);

  const p = add(ro, mul(rd, dist));
  const n = calcNormal(p, t);
  const matId = map(p, t).mat;
  const alb = albedo(matId, p);

  const diff = Math.max(0, dot(n, SUN));
  const sh = softShadow(add(p, mul(n, 0.002)), SUN, t);
  const occ = ambientOcclusion(p, n, t);

  const viewDir = mul(rd, -1);
  const half = normalize(add(SUN, viewDir));
  const spec =
    Math.pow(Math.max(0, dot(n, half)), 52) * (matId === MAT_BLOB ? 0.9 : 0.18);

  // Ambient (sky-tinted) + key light + a cheap sky bounce from above.
  let col = mul(mulv(alb, vec(0.26, 0.32, 0.44)), occ);
  col = add(col, mul(alb, diff * sh));
  col = add(col, mul(vec(1.0, 0.95, 0.85), spec * sh));
  const skyFill = Math.max(0, n.y) * 0.16 * occ;
  col = add(col, mulv(alb, vec(skyFill, skyFill, skyFill * 1.25)));

  // Distance fog blends far hits into the sky.
  const fog = 1 - Math.exp(-dist * 0.018);
  return mix(col, sky(rd), fog * 0.55);
}

// Tone map (Reinhard) + gamma, to a 0–255 byte.
const to8 = (c) => Math.round(Math.pow(clamp(c / (1 + c)), 1 / 2.2) * 255);

/**
 * Render one frame to a packed RGB Uint8Array.
 * @param {number} width
 * @param {number} height
 * @param {number} t  animation time (seconds)
 * @param {{charAspect?:number, azimuth?:number}} [opts]
 */
export function renderFrame(width, height, t, opts = {}) {
  const charAspect = opts.charAspect ?? 1; // 0.5 for tall terminal cells
  const az = opts.azimuth ?? t * 0.25;
  const radius = 4.3;
  const ro = vec(Math.sin(az) * radius, 1.55, Math.cos(az) * radius);
  const target = vec(0, 0.1, 0);

  const fwd = normalize(sub(target, ro));
  const right = normalize(cross(fwd, vec(0, 1, 0)));
  const up = cross(right, fwd);
  const focal = 1.7;
  const aspect = (width / height) * charAspect;

  const rgb = new Uint8Array(width * height * 3);
  for (let j = 0; j < height; j++) {
    const v = 1 - ((j + 0.5) / height) * 2;
    for (let i = 0; i < width; i++) {
      const u = (((i + 0.5) / width) * 2 - 1) * aspect;
      const rd = normalize(add(add(mul(right, u), mul(up, v)), mul(fwd, focal)));
      const col = shade(ro, rd, t);
      const o = (j * width + i) * 3;
      rgb[o] = to8(col.x);
      rgb[o + 1] = to8(col.y);
      rgb[o + 2] = to8(col.z);
    }
  }
  return rgb;
}
