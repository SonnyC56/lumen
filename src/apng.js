// Animated PNG (APNG) encoder. Extends a normal PNG with an `acTL` control
// chunk plus, per frame, an `fcTL` (frame control) and an `fdAT` (frame data) —
// except frame 0, whose pixels live in the standard `IDAT` so non-APNG viewers
// still show something. Built entirely on the primitives in png.js + Node zlib.
//
// Spec: https://wiki.mozilla.org/APNG_Specification
import { SIGNATURE, chunk, ihdr, compressScanlines } from "./png.js";

/**
 * @param {number} width
 * @param {number} height
 * @param {Array<Uint8Array|Buffer>} frames  packed RGB buffers, one per frame
 * @param {{fps?: number, loops?: number}} [opts]  loops 0 = infinite
 * @returns {Buffer}
 */
export function encodeAPNG(width, height, frames, opts = {}) {
  if (frames.length === 0) throw new Error("encodeAPNG: need at least one frame");
  const fps = opts.fps ?? 20;
  const loops = opts.loops ?? 0;

  const parts = [SIGNATURE, chunk("IHDR", ihdr(width, height))];

  const actl = Buffer.alloc(8);
  actl.writeUInt32BE(frames.length, 0); // num_frames
  actl.writeUInt32BE(loops, 4); // num_plays (0 = loop forever)
  parts.push(chunk("acTL", actl));

  // fcTL and fdAT share one monotonically increasing sequence counter.
  let seq = 0;
  const frameControl = () => {
    const b = Buffer.alloc(26);
    b.writeUInt32BE(seq++, 0); // sequence_number
    b.writeUInt32BE(width, 4);
    b.writeUInt32BE(height, 8);
    b.writeUInt32BE(0, 12); // x_offset
    b.writeUInt32BE(0, 16); // y_offset
    b.writeUInt16BE(1, 20); // delay_num
    b.writeUInt16BE(fps, 22); // delay_den → delay = 1/fps seconds
    b[24] = 0; // dispose_op = NONE
    b[25] = 0; // blend_op = SOURCE (full opaque frames overwrite)
    return b;
  };

  frames.forEach((rgb, i) => {
    const data = compressScanlines(width, height, rgb);
    parts.push(chunk("fcTL", frameControl()));
    if (i === 0) {
      parts.push(chunk("IDAT", data));
    } else {
      const fdat = Buffer.alloc(4 + data.length);
      fdat.writeUInt32BE(seq++, 0); // sequence_number
      data.copy(fdat, 4);
      parts.push(chunk("fdAT", fdat));
    }
  });

  parts.push(chunk("IEND", Buffer.alloc(0)));
  return Buffer.concat(parts);
}
