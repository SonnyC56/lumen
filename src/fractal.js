// Distance estimator for the Mandelbulb — the canonical 3D fractal of
// raymarching. We iterate z → z^power + c in spherical coordinates and use the
// running derivative `dr` to turn the escape radius into a distance bound
// (Hubbard–Douady potential). Also returns an "orbit trap" (the closest the
// orbit came to the origin) which makes a lovely color field.
//
// Reference: https://www.iquilezles.org/www/articles/mandelbulb/mandelbulb.htm

/**
 * @param {{x:number,y:number,z:number}} p
 * @param {{power?:number, iterations?:number}} [opts]
 * @returns {{d:number, trap:number}}
 */
export function mandelbulb(p, opts = {}) {
  const power = opts.power ?? 8;
  const iterations = opts.iterations ?? 8;

  let zx = p.x, zy = p.y, zz = p.z;
  let dr = 1.0;
  let r = 0.0;
  let trap = 1e9;

  for (let i = 0; i < iterations; i++) {
    r = Math.sqrt(zx * zx + zy * zy + zz * zz);
    // Escaped, or sitting on the singular origin where the polar form is
    // undefined (acos(0/0)). Either way, stop iterating.
    if (r > 2.0 || r < 1e-9) break;
    trap = Math.min(trap, r);

    // to polar
    const theta = Math.acos(zz / r) * power;
    const phi = Math.atan2(zy, zx) * power;
    const zr = Math.pow(r, power);
    dr = Math.pow(r, power - 1) * power * dr + 1.0;

    // back to cartesian, plus c = p
    const st = Math.sin(theta);
    zx = zr * st * Math.cos(phi) + p.x;
    zy = zr * st * Math.sin(phi) + p.y;
    zz = zr * Math.cos(theta) + p.z;
  }

  // Guard r=0 (point at the origin) so log is finite.
  const d = (0.5 * Math.log(Math.max(r, 1e-9)) * r) / dr;
  return { d, trap: Math.min(trap, 1) };
}

/**
 * The Juliabulb: the same z → z^power iteration but with a FIXED constant `c`
 * (instead of c = p). Different constants yield wildly different connected
 * shapes — which is exactly what makes it a good hash-seeded "fractal fingerprint".
 * @param {{x:number,y:number,z:number}} p
 * @param {{x:number,y:number,z:number}} c  the seed constant
 * @param {{power?:number, iterations?:number}} [opts]
 * @returns {{d:number, trap:number}}
 */
export function juliabulb(p, c, opts = {}) {
  const power = opts.power ?? 8;
  const iterations = opts.iterations ?? 10;

  let zx = p.x, zy = p.y, zz = p.z;
  let dr = 1.0;
  let r = 0.0;
  let trap = 1e9;

  for (let i = 0; i < iterations; i++) {
    r = Math.sqrt(zx * zx + zy * zy + zz * zz);
    if (r > 2.0 || r < 1e-9) break;
    trap = Math.min(trap, r);

    const theta = Math.acos(zz / r) * power;
    const phi = Math.atan2(zy, zx) * power;
    const zr = Math.pow(r, power);
    dr = Math.pow(r, power - 1) * power * dr + 1.0;

    const st = Math.sin(theta);
    zx = zr * st * Math.cos(phi) + c.x;
    zy = zr * st * Math.sin(phi) + c.y;
    zz = zr * Math.cos(theta) + c.z;
  }

  const d = (0.5 * Math.log(Math.max(r, 1e-9)) * r) / dr;
  return { d, trap: Math.min(trap, 1) };
}
