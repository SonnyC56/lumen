import { test } from "node:test";
import assert from "node:assert/strict";
import { encodeAPNG } from "../src/apng.js";

const SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

function readChunks(buf) {
  const chunks = [];
  let off = 8;
  while (off < buf.length) {
    const len = buf.readUInt32BE(off);
    const type = buf.toString("ascii", off + 4, off + 8);
    chunks.push({ type, data: buf.subarray(off + 8, off + 8 + len) });
    off += 12 + len;
  }
  return chunks;
}

function frame(w, h, fill) {
  const rgb = new Uint8Array(w * h * 3);
  rgb.fill(fill);
  return rgb;
}

test("encodeAPNG emits a valid APNG chunk stream", () => {
  const w = 3;
  const h = 2;
  const frames = [frame(w, h, 10), frame(w, h, 120), frame(w, h, 250)];
  const png = encodeAPNG(w, h, frames, { fps: 20 });

  assert.ok(png.subarray(0, 8).equals(SIGNATURE));
  const chunks = readChunks(png);
  const types = chunks.map((c) => c.type);

  // acTL must come before the first IDAT.
  assert.ok(types.indexOf("acTL") < types.indexOf("IDAT"));
  assert.deepEqual(types, ["IHDR", "acTL", "fcTL", "IDAT", "fcTL", "fdAT", "fcTL", "fdAT", "IEND"]);

  // acTL reports the right frame count + infinite loop.
  const actl = chunks.find((c) => c.type === "acTL").data;
  assert.equal(actl.readUInt32BE(0), 3); // num_frames
  assert.equal(actl.readUInt32BE(4), 0); // num_plays = loop forever

  // Sequence numbers strictly increase across fcTL + fdAT (0,1,2,3,4).
  const seqs = chunks
    .filter((c) => c.type === "fcTL" || c.type === "fdAT")
    .map((c) => c.data.readUInt32BE(0));
  assert.deepEqual(seqs, [0, 1, 2, 3, 4]);

  // fcTL geometry + delay are correct.
  const fctl0 = chunks.find((c) => c.type === "fcTL").data;
  assert.equal(fctl0.readUInt32BE(4), w);
  assert.equal(fctl0.readUInt32BE(8), h);
  assert.equal(fctl0.readUInt16BE(22), 20); // delay_den (fps)
});

test("a single-frame APNG still has acTL + one fcTL + IDAT", () => {
  const png = encodeAPNG(2, 2, [frame(2, 2, 42)]);
  const types = readChunks(png).map((c) => c.type);
  assert.deepEqual(types, ["IHDR", "acTL", "fcTL", "IDAT", "IEND"]);
});
