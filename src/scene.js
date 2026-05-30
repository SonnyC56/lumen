// The scene SDF. `map(p, t)` returns the nearest surface distance plus a
// material id so the renderer can shade the ground and the sculpture differently.
import { vec, sub, mul, normalize, rotateX, rotateY } from "./vec3.js";
import { plane, sphere, opSmoothUnion } from "./sdf.js";

export const MAT_GROUND = 0;
export const MAT_BLOB = 1;

// Four arms at the vertices of a regular tetrahedron. The tetrahedral symmetry
// means the metaball always reads as a clean, balanced 4-pointed "jack" no
// matter how it's rotated.
const TETRA = [
  vec(1, 1, 1),
  vec(1, -1, -1),
  vec(-1, 1, -1),
  vec(-1, -1, 1),
].map(normalize);

/**
 * @param {{x:number,y:number,z:number}} p
 * @param {number} t  animation time (seconds)
 * @returns {{d:number, mat:number}}
 */
export function map(p, t) {
  const dGround = plane(p, -1.2);

  // Tumble the whole sculpture around two axes.
  let local = sub(p, vec(0, 0.3, 0));
  local = rotateY(rotateX(local, t * 0.45 + 0.3), t * 0.6);

  // A central sphere with four arms that smoothly extend and retract — the
  // sculpture gently "breathes".
  let dBlob = sphere(local, 0.55);
  const reach = 0.72 + 0.12 * Math.sin(t * 1.2);
  for (const dir of TETRA) {
    dBlob = opSmoothUnion(dBlob, sphere(sub(local, mul(dir, reach)), 0.34), 0.32);
  }

  return dGround < dBlob
    ? { d: dGround, mat: MAT_GROUND }
    : { d: dBlob, mat: MAT_BLOB };
}

/** Distance-only entry point (used by normals / shadows / AO). */
export const sdf = (p, t) => map(p, t).d;
