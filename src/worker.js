// worker_threads entry. Renders a band of rows for one frame and ships the
// pixels back by transferring the ArrayBuffer (no copy). Scenes are resolved by
// name here — functions can't cross the thread boundary, only the name does.
import { parentPort } from "node:worker_threads";
import { resolveScene } from "./scenes.js";
import { renderBand } from "./render.js";

parentPort.on("message", (msg) => {
  const { id, sceneSpec, width, height, y0, y1, t, opts } = msg;
  try {
    const scene = resolveScene(sceneSpec);
    const band = renderBand(scene, width, height, y0, y1, t, opts);
    parentPort.postMessage({ id, y0, ok: true, buffer: band.buffer }, [band.buffer]);
  } catch (err) {
    parentPort.postMessage({ id, ok: false, error: String(err && err.message ? err.message : err) });
  }
});
