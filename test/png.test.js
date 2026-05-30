import { test } from "node:test";
import assert from "node:assert/strict";
import zlib from "node:zlib";
import { encodePNG } from "../src/png.js";

const SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

function readChunks(buf) {
  const chunks = [];
  let off = 8;
  while (off < buf.length) {
    const len = buf.readUInt32BE(off);
    const type = buf.toString("ascii", off + 4, off + 8);
    const data = buf.subarray(off + 8, off + 8 + len);
    chunks.push({ type, data });
    off += 12 + len;
  }
  return chunks;
}

test("encodePNG produces a valid signature + chunk layout", () => {
  const w = 4;
  const h = 3;
  const rgb = new Uint8Array(w * h * 3);
  for (let i = 0; i < rgb.length; i++) rgb[i] = (i * 37) & 0xff;

  const png = encodePNG(w, h, rgb);
  assert.ok(png.subarray(0, 8).equals(SIGNATURE), "PNG signature");

  const chunks = readChunks(png);
  assert.deepEqual(chunks.map((c) => c.type), ["IHDR", "IDAT", "IEND"]);

  const ihdr = chunks[0].data;
  assert.equal(ihdr.readUInt32BE(0), w);
  assert.equal(ihdr.readUInt32BE(4), h);
  assert.equal(ihdr[8], 8); // bit depth
  assert.equal(ihdr[9], 2); // truecolor RGB
});

test("IDAT inflates back to filtered scanlines with the original pixels", () => {
  const w = 2;
  const h = 2;
  const rgb = Uint8Array.from([
    255, 0, 0, 0, 255, 0, // row 0: red, green
    0, 0, 255, 9, 9, 9, // row 1: blue, gray
  ]);
  const png = encodePNG(w, h, rgb);
  const idat = readChunks(png).find((c) => c.type === "IDAT").data;
  const raw = zlib.inflateSync(idat);

  const stride = w * 3;
  // Each scanline is prefixed with a 0 filter byte.
  assert.equal(raw[0], 0);
  assert.deepEqual([...raw.subarray(1, 1 + stride)], [255, 0, 0, 0, 255, 0]);
  assert.equal(raw[1 + stride], 0);
  assert.deepEqual([...raw.subarray(2 + stride, 2 + stride * 2)], [0, 0, 255, 9, 9, 9]);
});
