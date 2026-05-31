# lumen

A **multi-core, zero-dependency raymarcher** that renders a 3D Mandelbulb fractal
to your terminal in truecolor ASCII — and exports it as a still **PNG** or a
seamless looping **animated PNG**, all encoded by hand on top of nothing but
Node's built-in `zlib`.

No `npm install`. No `node_modules`. No GPU. Just Node ≥ 18.

![A raymarched Mandelbulb fractal with orbit-trap coloring on a reflective floor](docs/mandelbulb.png)

![A seamless looping animation of the Mandelbulb morphing and orbiting](docs/mandelbulb-spin.png)

*Both images were written by lumen itself. The second is a real animated PNG (APNG) — 36 frames in one file. (GitHub animates it inline.)*

## Quick start

```bash
node src/cli.js                                   # animate in your terminal (Ctrl-C)
node src/cli.js --scene mandelbulb --snapshot     # one frame, ASCII
node src/cli.js --snapshot --png out.png          # ...and a 640x400 PNG
node src/cli.js --apng spin.png                   # a seamless looping animated PNG
node src/cli.js --scene jack                       # a different scene
npm test                                          # 23 tests, zero frameworks
```

## What makes it interesting

- **A real 3D fractal.** The default scene is a **Mandelbulb**, sphere-traced with
  a distance estimator and tinted by an orbit trap ([`fractal.js`](src/fractal.js)).
- **It looks good.** Reflections with Schlick Fresnel, anti-aliasing, soft shadows,
  ambient occlusion, a cosine-palette material model, and a mirror floor.
- **It's fast — across all your cores.** Frames are split into horizontal bands and
  rendered in parallel with Node `worker_threads` ([`pool.js`](src/pool.js) /
  [`worker.js`](src/worker.js)). On a 32-core box a 720×540 Mandelbulb drops from
  ~15s to ~3s. Falls back to single-threaded automatically.
- **It writes its own image formats.** PNG and **APNG** are assembled by hand —
  chunks, CRC-32, the `acTL`/`fcTL`/`fdAT` animation control chunks — using only
  Node's `zlib` for DEFLATE ([`png.js`](src/png.js) / [`apng.js`](src/apng.js)).
- **Still a terminal toy.** Renders to 24-bit ANSI ASCII so you can just watch it spin.
- **Zero dependencies.** Every line is in this repo. Tests use the built-in
  `node:test` runner.

## Scenes

| `--scene mandelbulb` (default) | `--scene jack` | `--scene columns` |
|:--:|:--:|:--:|
| ![](docs/mandelbulb.png) | ![](docs/jack.png) | ![](docs/columns.png) |
| power-8 fractal, orbit-trap color | tetrahedral metaball | infinite repeated colonnade |

All scenes animate over a fixed period, so `--apng` loops are seamless.

## Fractal identicons — a unique 3D fingerprint for any string

```bash
node src/cli.js --identicon "alice@example.com" --snapshot --png alice.png
node src/cli.js --identicon "alice@example.com" --apng alice.png   # animated
```

Hash a string (SHA-256, a Node built-in) and read bytes out of the digest to seed
a **Juliabulb** — its constant `c`, its fractal power, a color palette, and the
camera. The result is a deterministic, one-of-a-kind 3D fractal avatar: the same
string always produces the same fractal; different strings produce visibly
different shapes *and* colors. It exports as a still or a looping animation.

| `"alice@example.com"` | `"bob@example.com"` |
|:--:|:--:|
| ![](docs/id-alice.png) | ![](docs/id-bob.png) |

![Animated fractal identicon spinning](docs/id-alice-spin.png)

**Why this is new.** Conventional identicons are 2D — pixel sprites (GitHub,
Blockies), geometric tiles (Jdenticon), or RandomArt. The canonical
[`awesome-identicons`](https://github.com/drhus/awesome-identicons) catalog lists
~29 generators and **none is a 3D raymarched / distance-estimated fractal**, let
alone an animated one. Mandelbulb/Juliabulb raymarchers exist, and 2D "fractal"
hash-art exists, but a **hash-seeded, distance-estimated 3D-fractal identicon
rendered as a looping animated PNG** appears to be a genuinely new combination
(checked against the catalog above and GitHub/npm searches, May 2026).

## Run it as a service

```bash
npm run serve            # http://localhost:8787  (PORT env to change)
```

A zero-dependency `node:http` server that renders identicons on demand:

| Route | What |
|---|---|
| `GET /` | a tiny self-contained demo page (type a name, watch the fractal) |
| `GET /avatar/<name>.png` | a still identicon — `?size=256` (64–1024), `?aa=` |
| `GET /avatar/<name>.apng` | an animated one — `?size=` `?frames=36` `?fps=18` |
| `GET /healthz` | liveness |

```html
<img src="http://localhost:8787/avatar/alice@example.com.png?size=128">
```

It renders across CPU cores via the worker pool. Because output is deterministic,
responses carry a strong `ETag` + `Cache-Control: immutable`, an in-memory cache
makes repeats instant, and concurrent requests for the same avatar are coalesced
into a single render. The HTTP bytes are identical to `--identicon` from the CLI.

## CLI options

```
-s, --scene <name>   mandelbulb | jack | columns        (default: mandelbulb)
    --identicon <s>  render a unique 3D-fractal fingerprint of string <s>
-w, --width <n>      ASCII columns          (default: terminal width)
-h, --height <n>     ASCII rows             (default: terminal height)
    --fps <n>        target frame rate      (default: 24)
    --frames <n>     render N frames then exit
-t, --time <secs>    start / snapshot time
    --aa <n>         anti-aliasing samples per axis (default: 1; 2 for images)
    --bounces <n>    reflection bounces     (default: 1)
    --threads <n>    worker threads         (default: min(cores, 8))
    --snapshot       render a single frame and exit
    --no-color       monochrome ASCII
    --png <file>     also write a PNG (--png-width / --png-height, default 640x400)
    --apng <file>    write a looping animated PNG (--apng-width/-height, 36 frames)
    --help
```

## How it works

Per sub-pixel sample, per frame:

1. **Camera** builds a ray ([`render.js`](src/render.js)).
2. **Sphere tracing** steps along it by the distance to the nearest surface — the
   scene SDF ([`scenes.js`](src/scenes.js), primitives in [`sdf.js`](src/sdf.js),
   the fractal DE in [`fractal.js`](src/fractal.js)) — until it grazes a surface.
3. **Shading** estimates the normal from the SDF gradient, then sums ambient +
   Lambert diffuse + Blinn-Phong specular, gated by a penumbra **soft shadow** and
   **ambient occlusion**, with distance fog.
4. **Reflection** casts a bounce ray and blends it in by a Schlick Fresnel term.
5. **Anti-aliasing** averages an `aa × aa` grid of these samples.
6. **Output** → 24-bit ANSI ASCII ([`ascii.js`](src/ascii.js)), a PNG, or an APNG.

The parallelism is the fun systems bit: a [`RenderPool`](src/pool.js) keeps a set
of workers alive, hands each a band of rows per frame (passing only the scene
*name* + numbers — functions can't cross the thread boundary), and reassembles the
transferred pixel buffers. Animated-PNG export reuses the pool across frames.

## Project layout

```
src/
  vec3.js     3D vector math (pure functions)
  sdf.js      signed-distance primitives + combinators (incl. space repetition)
  fractal.js  Mandelbulb distance estimator + orbit trap
  scenes.js   the scene gallery: geometry, materials, cameras
  render.js   raymarch + lighting + reflections + AA  (renderBand for workers)
  worker.js   worker_threads entry — renders a band of rows
  pool.js     thread pool; splits/reassembles frames; single-thread fallback
  ascii.js    RGB → truecolor ANSI ASCII
  png.js      PNG primitives (chunks, CRC-32) + still encoder
  apng.js     animated-PNG encoder (acTL / fcTL / fdAT)
  cli.js      arg parsing, the animation loop, snapshot/PNG/APNG modes
test/         node:test suites for vec3, sdf/scenes, fractal, and APNG
```

## Tests

`npm test` runs 23 tests with the built-in Node runner — vector math, SDF
primitives + every registered scene, the Mandelbulb estimator (including that it
never overshoots the surface), and the APNG encoder (chunk order, sequence
numbers, frame count). No test framework to install.

## License

MIT
