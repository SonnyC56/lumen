#!/usr/bin/env node
// lumen — a zero-dependency terminal raymarcher.
//
//   node src/cli.js                  animate in the terminal (Ctrl-C to quit)
//   node src/cli.js --snapshot       render one frame
//   node src/cli.js --snapshot --png lumen.png   ...and save a PNG
import { writeFileSync } from "node:fs";
import { renderFrame } from "./render.js";
import { frameToAnsi } from "./ascii.js";
import { encodePNG } from "./png.js";

function parseArgs(argv) {
  const a = {
    width: null,
    height: null,
    fps: 24,
    frames: Infinity,
    time: 0,
    snapshot: false,
    color: true,
    png: null,
    pngWidth: 640,
    pngHeight: 400,
    help: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const next = () => argv[++i];
    switch (arg) {
      case "-w": case "--width": a.width = parseInt(next(), 10); break;
      case "-h": case "--height": a.height = parseInt(next(), 10); break;
      case "--fps": a.fps = Math.max(1, parseInt(next(), 10)); break;
      case "--frames": a.frames = Math.max(1, parseInt(next(), 10)); break;
      case "-t": case "--time": a.time = parseFloat(next()); break;
      case "--snapshot": a.snapshot = true; break;
      case "--no-color": a.color = false; break;
      case "--png": a.png = next(); break;
      case "--png-width": a.pngWidth = parseInt(next(), 10); break;
      case "--png-height": a.pngHeight = parseInt(next(), 10); break;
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

const HELP = `lumen — a zero-dependency terminal raymarcher

Usage: lumen [options]

  -w, --width <n>     ASCII columns       (default: terminal width)
  -h, --height <n>    ASCII rows          (default: terminal height)
      --fps <n>       target frame rate   (default: 24)
      --frames <n>    render N frames then exit (default: until Ctrl-C)
  -t, --time <secs>   start time / snapshot time (default: 0)
      --snapshot      render a single frame and exit
      --no-color      monochrome ASCII (no ANSI truecolor)
      --png <file>    also write the frame as a PNG (square pixels)
      --png-width <n> / --png-height <n>   PNG size (default: 640x400)
      --help          this message
`;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const CHAR_ASPECT = 0.5; // terminal cells are ~2x taller than wide

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    process.stdout.write(HELP);
    return;
  }

  const width = opts.width ?? Math.min(process.stdout.columns || 100, 140);
  const height = opts.height ?? Math.min((process.stdout.rows || 44) - 1, 60);

  if (opts.snapshot) {
    const rgb = renderFrame(width, height, opts.time, { charAspect: CHAR_ASPECT });
    process.stdout.write(frameToAnsi(width, height, rgb, { color: opts.color }) + "\n");
    if (opts.png) {
      const png = renderFrame(opts.pngWidth, opts.pngHeight, opts.time, { charAspect: 1 });
      writeFileSync(opts.png, encodePNG(opts.pngWidth, opts.pngHeight, png));
      process.stderr.write(`Wrote ${opts.png} (${opts.pngWidth}x${opts.pngHeight})\n`);
    }
    return;
  }

  // Animation loop.
  const interactive = process.stdout.isTTY && opts.frames === Infinity;
  if (interactive) {
    process.stdout.write("\x1b[?25l"); // hide cursor
    const restore = () => {
      process.stdout.write("\x1b[?25h\x1b[0m\n"); // show cursor, reset
      process.exit(0);
    };
    process.on("SIGINT", restore);
    process.on("SIGTERM", restore);
  }

  const frameMs = 1000 / opts.fps;
  let frame = 0;
  while (frame < opts.frames) {
    const start = Date.now();
    const t = opts.time + frame / opts.fps;
    const rgb = renderFrame(width, height, t, { charAspect: CHAR_ASPECT });
    const text = frameToAnsi(width, height, rgb, { color: opts.color });
    // Home the cursor (no full clear → no flicker) and repaint.
    process.stdout.write((interactive ? "\x1b[H" : "") + text + "\n");
    frame++;
    if (frame < opts.frames) {
      await sleep(Math.max(0, frameMs - (Date.now() - start)));
    }
  }
  if (interactive) process.stdout.write("\x1b[?25h\x1b[0m");
}

main().catch((err) => {
  process.stdout.write("\x1b[?25h\x1b[0m"); // make sure the cursor comes back
  console.error(err);
  process.exit(1);
});
