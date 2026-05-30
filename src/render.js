// The raymarcher. Per sub-pixel sample: build a camera ray, sphere-trace the
// scene SDF, shade the hit (ambient + diffuse + specular + soft shadow + AO),
// then cast a reflection ray (Schlick Fresnel) and blend. Anti-aliasing averages
// an aa×aa grid of samples per pixel. `renderBand` does an arbitrary row range so
// the thread pool can split a frame across CPU cores.
import {
  vec, add, sub, mul, dot, cross, normalize, mix, mulv, reflect as reflectVec,
} from "./vec3.js";

const MAX_STEPS = 150;
const MAX_DIST = 28;
const SUN = normalize(vec(0.7, 0.78, 0.45));
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));

function raymarch(scene, ro, rd, t) {
  let dist = 0.02;
  for (let i = 0; i < MAX_STEPS; i++) {
    const p = add(ro, mul(rd, dist));
    const d = scene.map(p, t).d;
    if (d < Math.max(0.0006, 0.0005 * dist)) return dist;
    dist += d;
    if (dist > MAX_DIST) break;
  }
  return -1;
}

function calcNormal(scene, p, t) {
  const e = 0.0006;
  return normalize(
    vec(
      scene.map(add(p, vec(e, 0, 0)), t).d - scene.map(sub(p, vec(e, 0, 0)), t).d,
      scene.map(add(p, vec(0, e, 0)), t).d - scene.map(sub(p, vec(0, e, 0)), t).d,
      scene.map(add(p, vec(0, 0, e)), t).d - scene.map(sub(p, vec(0, 0, e)), t).d
    )
  );
}

function softShadow(scene, ro, rd, t) {
  let res = 1;
  let dist = 0.03;
  for (let i = 0; i < 36; i++) {
    const h = scene.map(add(ro, mul(rd, dist)), t).d;
    if (h < 0.0008) return 0;
    res = Math.min(res, (12 * h) / dist);
    dist += clamp(h, 0.012, 0.3);
    if (dist > 12) break;
  }
  return clamp(res);
}

function ambientOcclusion(scene, p, n, t) {
  let occ = 0;
  let sca = 1;
  for (let i = 0; i < 5; i++) {
    const h = 0.015 + 0.12 * i;
    occ += (h - scene.map(add(p, mul(n, h)), t).d) * sca;
    sca *= 0.8;
  }
  return clamp(1 - 1.5 * occ);
}

function background(scene, rd) {
  if (scene.background) return scene.background(rd);
  const up = clamp(rd.y * 0.5 + 0.5);
  let col = mix(vec(0.58, 0.5, 0.42), vec(0.15, 0.27, 0.55), Math.pow(up, 0.7));
  const s = Math.max(0, dot(rd, SUN));
  return add(col, mul(vec(1, 0.85, 0.6), 0.4 * Math.pow(s, 64)));
}

function localShade(scene, ro, rd, p, n, t) {
  const matId = scene.map(p, t).mat;
  const mat = scene.material(p, n, matId, t);
  const diff = Math.max(0, dot(n, SUN));
  const sh = softShadow(scene, add(p, mul(n, 0.0015)), SUN, t);
  const occ = ambientOcclusion(scene, p, n, t);
  const half = normalize(add(SUN, mul(rd, -1)));
  const spec = Math.pow(Math.max(0, dot(n, half)), mat.specPow) * mat.specStr;

  let col = mul(mulv(mat.albedo, vec(0.30, 0.34, 0.42)), occ); // ambient
  col = add(col, mul(mat.albedo, diff * sh)); // diffuse
  col = add(col, mul(vec(1, 0.96, 0.88), spec * sh)); // specular
  const skyFill = Math.max(0, n.y) * 0.12 * occ;
  col = add(col, mulv(mat.albedo, vec(skyFill, skyFill, skyFill * 1.2)));
  return { col, reflect: mat.reflect };
}

function trace(scene, ro, rd, t, bounces) {
  const dist = raymarch(scene, ro, rd, t);
  if (dist < 0) return background(scene, rd);

  const p = add(ro, mul(rd, dist));
  const n = calcNormal(scene, p, t);
  const { col, reflect } = localShade(scene, ro, rd, p, n, t);

  let out = col;
  if (bounces > 0 && reflect > 0) {
    // Schlick: reflectivity rises at grazing angles.
    const fres = reflect + (1 - reflect) * Math.pow(1 - Math.max(0, dot(n, mul(rd, -1))), 5);
    const rdir = normalize(reflectVec(rd, n));
    const rcol = trace(scene, add(p, mul(n, 0.0025)), rdir, t, bounces - 1);
    out = mix(out, rcol, clamp(fres));
  }

  const fog = 1 - Math.exp(-dist * 0.02);
  return mix(out, background(scene, rd), fog * 0.4);
}

const to8 = (c) => Math.round(Math.pow(clamp(c / (1 + c)), 1 / 2.2) * 255);

/**
 * Render rows [y0, y1) of a frame.
 * @returns {Uint8Array} packed RGB for those rows: (y1-y0)*width*3 bytes.
 */
export function renderBand(scene, width, height, y0, y1, t, opts = {}) {
  const aa = Math.max(1, Math.floor(opts.aa ?? 1));
  const bounces = opts.bounces ?? 1;
  const charAspect = opts.charAspect ?? 1;

  const cam = scene.camera(t);
  const fwd = normalize(sub(cam.target, cam.ro));
  const right = normalize(cross(fwd, vec(0, 1, 0)));
  const up = cross(right, fwd);
  const aspect = (width / height) * charAspect;
  const inv = 1 / (aa * aa);

  const rgb = new Uint8Array((y1 - y0) * width * 3);
  for (let j = y0; j < y1; j++) {
    for (let i = 0; i < width; i++) {
      let r = 0, g = 0, b = 0;
      for (let sy = 0; sy < aa; sy++) {
        for (let sx = 0; sx < aa; sx++) {
          const u = (((i + (sx + 0.5) / aa) / width) * 2 - 1) * aspect;
          const v = 1 - ((j + (sy + 0.5) / aa) / height) * 2;
          const rd = normalize(add(add(mul(right, u), mul(up, v)), mul(fwd, cam.focal)));
          const c = trace(scene, cam.ro, rd, t, bounces);
          r += c.x;
          g += c.y;
          b += c.z;
        }
      }
      const o = ((j - y0) * width + i) * 3;
      rgb[o] = to8(r * inv);
      rgb[o + 1] = to8(g * inv);
      rgb[o + 2] = to8(b * inv);
    }
  }
  return rgb;
}

export function renderFrame(scene, width, height, t, opts = {}) {
  return renderBand(scene, width, height, 0, height, t, opts);
}
