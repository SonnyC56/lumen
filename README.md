# lumen

A tiny **raymarcher that runs in your terminal** — and has **zero dependencies**.
It sphere-traces a signed-distance scene, lights it with diffuse + specular +
soft shadows + ambient occlusion, and paints the result as truecolor ANSI ASCII.
It can also export any frame as a real PNG, using nothing but Node's built-in
`zlib`.

![A rendered frame: a warm tetrahedral metaball sculpture on a checkerboard floor under a gradient sky](docs/lumen.png)

*(that's a 960×600 PNG written by `lumen` itself — see [`src/png.js`](src/png.js))*

## Why

It's a complete little graphics engine you can read in an afternoon: real
raymarching math, real lighting, a hand-rolled PNG encoder — and **not a single
`npm install`**. Runs anywhere Node ≥ 18 does.

## Quick start

```bash
node src/cli.js            # animate in your terminal — Ctrl-C to quit
node src/cli.js --snapshot # render one frame and exit
node src/cli.js --snapshot --png out.png   # ...and save it as a PNG
npm test                   # run the suite (node --test, zero deps)
```

No install step. No `node_modules`. Just Node.

## What you're looking at

A central sphere with four arms at the vertices of a regular tetrahedron, melted
together with a smooth-minimum union so it reads as one organic "jack". It tumbles
on two axes and the arms slowly extend and retract, so the sculpture appears to
breathe. The floor is a checkerboard plane; the sky is a gradient with a soft sun
glow in the light direction.

## CLI options

```
-w, --width <n>      ASCII columns        (default: terminal width)
-h, --height <n>     ASCII rows           (default: terminal height)
    --fps <n>        target frame rate    (default: 24)
    --frames <n>     render N frames then exit (default: until Ctrl-C)
-t, --time <secs>    start / snapshot time
    --snapshot       render a single frame and exit
    --no-color       monochrome ASCII (no ANSI truecolor)
    --png <file>     also write the frame as a PNG (square pixels)
    --png-width <n> / --png-height <n>     PNG size (default: 640x400)
    --help
```

## How it works

The pipeline, per pixel, per frame:

1. **Camera** — build a ray from the eye through the pixel ([`render.js`](src/render.js)).
2. **Sphere tracing** — step along the ray by the distance to the nearest surface
   (the scene SDF in [`scene.js`](src/scene.js) / primitives in [`sdf.js`](src/sdf.js))
   until we're within ε of a surface or we exceed the far plane.
3. **Shading** — at the hit, estimate the normal from the SDF gradient, then add
   ambient + Lambert diffuse + Blinn-Phong specular, attenuated by a
   penumbra-style **soft shadow** and **ambient occlusion**, with distance fog into
   the sky.
4. **Tone map + gamma** → 0–255 RGB.
5. **Output** — either a luminance ramp + 24-bit ANSI color to the terminal
   ([`ascii.js`](src/ascii.js)), or a PNG ([`png.js`](src/png.js)).

The PNG encoder is the only "infrastructure" here and it's ~70 lines: build the
8-byte signature, an `IHDR` chunk, an `IDAT` chunk (filtered scanlines run through
`zlib.deflateSync`), and `IEND` — each chunk length-prefixed and CRC-32 checked.

## Project layout

```
src/
  vec3.js    3D vector math (pure functions, {x,y,z})
  sdf.js     signed distance primitives + boolean/smooth combinators
  scene.js   the animated scene SDF + materials
  render.js  camera, raymarch, normals, shadows, AO, lighting, tone map
  ascii.js   RGB buffer → truecolor ANSI ASCII
  png.js     RGB buffer → PNG (zlib + hand-rolled chunks/CRC)
  cli.js     arg parsing, the animation loop, snapshot/PNG modes
test/        node:test suites for vec3, sdf/scene, and the PNG encoder
```

## Tests

`npm test` runs the built-in Node test runner over the vector math, the SDF
primitives + scene, and the PNG encoder (it inflates the `IDAT` back and checks
the pixels round-trip). 15 tests, no test framework to install.

## License

MIT
