// A small render pool. Splits each frame into horizontal bands and renders them
// across `threads` worker_threads, reassembling into one RGB buffer. Falls back
// to single-threaded rendering when threads<=1 or if a worker ever errors.
import os from "node:os";
import { Worker } from "node:worker_threads";
import { resolveScene } from "./scenes.js";
import { renderBand } from "./render.js";

export class RenderPool {
  constructor(threads) {
    const cores = os.cpus()?.length || 1;
    // Default to a modest pool: the speedup is near-linear up to a handful of
    // workers, and spinning up dozens just to tear them down adds latency (and
    // has tripped native crashes on some Node builds). Users can push higher
    // explicitly with --threads at their own discretion.
    const fallbackDefault = Math.min(cores, 8);
    this.size = Math.max(1, Math.min(threads ?? fallbackDefault, 64));
    this.useWorkers = this.size > 1;
    this.workers = [];
    this._id = 0;

    if (this.useWorkers) {
      try {
        const url = new URL("./worker.js", import.meta.url);
        for (let i = 0; i < this.size; i++) this.workers.push(new Worker(url));
      } catch {
        this._disableWorkers();
      }
    }
  }

  get threads() {
    return this.useWorkers ? this.workers.length : 1;
  }

  _disableWorkers() {
    this.useWorkers = false;
    for (const w of this.workers) w.terminate();
    this.workers = [];
  }

  _single(sceneSpec, width, height, t, opts) {
    return renderBand(resolveScene(sceneSpec), width, height, 0, height, t, opts);
  }

  async renderFrame(sceneSpec, width, height, t, opts = {}) {
    if (!this.useWorkers) return this._single(sceneSpec, width, height, t, opts);

    const per = Math.ceil(height / this.workers.length);
    const bands = [];
    for (let y = 0; y < height; y += per) bands.push([y, Math.min(height, y + per)]);
    const out = new Uint8Array(width * height * 3);

    try {
      await Promise.all(
        bands.map(([y0, y1], idx) =>
          this._dispatch(this.workers[idx % this.workers.length], {
            id: this._id++,
            sceneSpec, width, height, y0, y1, t, opts,
          }).then((msg) => {
            out.set(new Uint8Array(msg.buffer), msg.y0 * width * 3);
          })
        )
      );
      return out;
    } catch {
      // A worker failed — drop to single-thread for this and all future frames.
      this._disableWorkers();
      return this._single(sceneSpec, width, height, t, opts);
    }
  }

  _dispatch(worker, message) {
    return new Promise((resolve, reject) => {
      const onMessage = (m) => {
        if (m.id !== message.id) return;
        worker.off("message", onMessage);
        worker.off("error", onError);
        m.ok ? resolve(m) : reject(new Error(m.error));
      };
      const onError = (err) => {
        worker.off("message", onMessage);
        reject(err);
      };
      worker.on("message", onMessage);
      worker.once("error", onError);
      worker.postMessage(message);
    });
  }

  async close() {
    await Promise.all(this.workers.map((w) => w.terminate()));
    this.workers = [];
  }
}
