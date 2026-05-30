#!/usr/bin/env node
// lumen — a zero-dependency, multi-core terminal raymarcher.
//
//   node src/cli.js                                  animate (Ctrl-C to quit)
//   node src/cli.js --scene mandelbulb --snapshot    one frame
//   node src/cli.js --snapshot --png out.png         ...and a PNG
//   node src/cli.js --apng spin.png --frames 48      a looping animated PNG
import { writeFileSync } from "node:fs";
import { RenderPool } from "./pool.js";
import { frameToAnsi } from "./ascii.js";
import { encodePNG } from "./png.js";
import { encodeAPNG } from "./apng.js";
import { sceneNames, PERIOD } from "./scenes.js";
import { deriveIdenticonParams } from "./identicon.js";

function parseArgs(argv) {
  const a = {
    scene: "mandelbulb",
    identicon: null,
    width: null, height: null,
    fps: 24, frames: Infinity, time: 0,
    aa: null, bounces: 1, threads: null,
    snapshot: false, color: true,
    png: null, pngWidth: 640, pngHeight: 400,
    apng: null, apngWidth: 360, apngHeight: 270, apngFrames: 36, apngFps: 18,
    help: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const next = () => argv[++i];
    switch (arg) {
      case "-s": case "--scene": a.scene = next(); break;
      case "--identicon": a.identicon = next(); break;
      case "-w": case "--width": a.width = parseInt(next(), 10); break;
      case "-h": case "--height": a.height = parseInt(next(), 10); break;
      case "--fps": a.fps = Math.max(1, parseInt(next(), 10)); break;
      case "--frames": a.frames = Math.max(1, parseInt(next(), 10)); break;
      case "-t": case "--time": a.time = parseFloat(next()); break;
      case "--aa": a.aa = Math.max(1, parseInt(next(), 10)); break;
      case "--bounces": a.bounces = Math.max(0, parseInt(next(), 10)); break;
      case "--threads": a.threads = Math.max(1, parseInt(next(), 10)); break;
      case "--snapshot": a.snapshot = true; break;
      case "--no-color": a.color = false; break;
      case "--png": a.png = next(); break;
      case "--png-width": a.pngWidth = parseInt(next(), 10); break;
      case "--png-height": a.pngHeight = parseInt(next(), 10); break;
      case "--apng": a.apng = next(); break;
      case "--apng-width": a.apngWidth = parseInt(next(), 10); break;
      case "--apng-height": a.apngHeight = parseInt(next(), 10); break;
      case "--help": a.help = true; break;
      default:
        if (arg.startsWith("-")) {
          process.stderr.write(`lumen: unknown option ${arg}\n`);
          process.exit(2);
        }
    }
  }
  return a;
}

const HELP = `lumen — a zero-dependency, multi-core terminal raymarcher

Usage: lumen [options]

  -s, --scene <name>   ${sceneNames().join(" | ")}   (default: mandelbulb)
      --identicon <s>  render a unique 3D-fractal "fingerprint" of string <s>
  -w, --width <n>      ASCII columns        (default: terminal width)
  -h, --height <n>     ASCII rows           (default: terminal height)
      --fps <n>        target frame rate    (default: 24)
      --frames <n>     render N frames then exit (default: until Ctrl-C)
  -t, --time <secs>    start / snapshot time
      --aa <n>         anti-aliasing samples per axis (default: 1; 2 for images)
      --bounces <n>    reflection bounces   (default: 1)
      --threads <n>    worker threads       (default: # CPU cores)
      --snapshot       render a single frame and exit
      --no-color       monochrome ASCII
      --png <file>     also write the frame as a PNG (default 640x400)
      --apng <file>    render a seamless looping animated PNG (default 360x270x36)
      --help

Scenes animate over ${(PERIOD).toFixed(2)}s, so animated-PNG loops are seamless.
`;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const CHAR_ASPECT = 0.5; // terminal cells are ~2x taller than wide

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    process.stdout.write(HELP);
    return;
  }
  // Resolve what we're rendering: a hash-seeded fractal identicon, or a named
  // gallery scene. `sceneSpec` is plain data so it can cross to worker threads.
  let sceneSpec;
  let label;
  if (opts.identicon != null) {
    const params = deriveIdenticonParams(opts.identicon);
    sceneSpec = { kind: "identicon", params };
    label = `identicon "${params.input}" (sha256:${params.hashHex.slice(0, 12)}…)`;
  } else {
    if (!sceneNames().includes(opts.scene)) {
      process.stderr.write(`lumen: unknown scene "${opts.scene}" — choose: ${sceneNames().join(", ")}\n`);
      process.exit(2);
    }
    sceneSpec = opts.scene;
    label = opts.scene;
  }

  const width = opts.width ?? Math.min(process.stdout.columns || 100, 160);
  const height = opts.height ?? Math.min((process.stdout.rows || 44) - 1, 70);
  const pool = new RenderPool(opts.threads);
  const imageAA = opts.aa ?? 2; // crisper for files
  const liveAA = opts.aa ?? 1;

  // ─── Animated PNG ──────────────────────────────────────────────────────────
  if (opts.apng) {
    const { apngWidth: w, apngHeight: h, apngFrames: n } = opts;
    process.stderr.write(
      `Rendering ${n} frames @ ${w}x${h}, aa=${imageAA}, scene=${label}, threads=${pool.threads}…\n`
    );
    const frames = [];
    const started = Date.now();
    for (let i = 0; i < n; i++) {
      const t = (i / n) * PERIOD; // exactly one period → seamless loop
      frames.push(await pool.renderFrame(sceneSpec, w, h, t, { aa: imageAA, bounces: opts.bounces, charAspect: 1 }));
      process.stderr.write(`\r  frame ${i + 1}/${n}`);
    }
    const png = encodeAPNG(w, h, frames, { fps: opts.apngFps });
    writeFileSync(opts.apng, png);
    process.stderr.write(
      `\nWrote ${opts.apng} (${w}x${h}, ${n} frames, ${((Date.now() - started) / 1000).toFixed(1)}s, ${(png.length / 1024).toFixed(0)} KB)\n`
    );
    await pool.close();
    return;
  }

  // ─── Single snapshot ─────────────────────────────────────────────────────────
  if (opts.snapshot) {
    const rgb = await pool.renderFrame(sceneSpec, width, height, opts.time, { aa: liveAA, bounces: opts.bounces, charAspect: CHAR_ASPECT });
    process.stdout.write(frameToAnsi(width, height, rgb, { color: opts.color }) + "\n");
    if (opts.png) {
      const png = await pool.renderFrame(sceneSpec, opts.pngWidth, opts.pngHeight, opts.time, { aa: imageAA, bounces: opts.bounces, charAspect: 1 });
      writeFileSync(opts.png, encodePNG(opts.pngWidth, opts.pngHeight, png));
      process.stderr.write(`Wrote ${opts.png} (${opts.pngWidth}x${opts.pngHeight})\n`);
    }
    await pool.close();
    return;
  }

  // ─── Live terminal animation ──────────────────────────────────────────────
  const interactive = process.stdout.isTTY && opts.frames === Infinity;
  if (interactive) {
    process.stdout.write("\x1b[?25l");
    const restore = async () => {
      process.stdout.write("\x1b[?25h\x1b[0m\n");
      await pool.close();
      process.exit(0);
    };
    process.on("SIGINT", restore);
    process.on("SIGTERM", restore);
  }

  const frameMs = 1000 / opts.fps;
  for (let frame = 0; frame < opts.frames; frame++) {
    const start = Date.now();
    const t = opts.time + frame / opts.fps;
    const rgb = await pool.renderFrame(sceneSpec, width, height, t, { aa: liveAA, bounces: opts.bounces, charAspect: CHAR_ASPECT });
    process.stdout.write((interactive ? "\x1b[H" : "") + frameToAnsi(width, height, rgb, { color: opts.color }) + "\n");
    if (frame + 1 < opts.frames) await sleep(Math.max(0, frameMs - (Date.now() - start)));
  }
  if (interactive) process.stdout.write("\x1b[?25h\x1b[0m");
  await pool.close();
}

main().catch((err) => {
  process.stdout.write("\x1b[?25h\x1b[0m");
  console.error(err);
  process.exit(1);
});
