// PNG encoding primitives, shared by the still-image encoder here and the
// animated-PNG encoder in apng.js. PNG = 8-byte signature + length-prefixed,
// CRC-32-checked chunks. DEFLATE comes from Node's built-in zlib; everything
// else is assembled by hand. No npm deps.
import zlib from "node:zlib";

export const SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

// Standard PNG CRC-32 (polynomial 0xEDB88320), precomputed table.
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

export function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** Build a single PNG chunk: length + type + data + CRC32(type+data). */
export function chunk(type, data) {
  const typeBuf = Buffer.from(type, "ascii");
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}

/** Standard 13-byte IHDR payload for an 8-bit truecolor (RGB) image. */
export function ihdr(width, height) {
  const b = Buffer.alloc(13);
  b.writeUInt32BE(width, 0);
  b.writeUInt32BE(height, 4);
  b[8] = 8; // bit depth
  b[9] = 2; // color type 2 = truecolor RGB
  b[10] = 0; // compression
  b[11] = 0; // filter
  b[12] = 0; // interlace
  return b;
}

/** RGB pixels → zlib-compressed scanlines, each prefixed with filter byte 0. */
export function compressScanlines(width, height, rgb) {
  const src = Buffer.isBuffer(rgb)
    ? rgb
    : Buffer.from(rgb.buffer, rgb.byteOffset, rgb.byteLength);
  const stride = width * 3;
  const raw = Buffer.alloc(height * (stride + 1));
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0;
    src.copy(raw, y * (stride + 1) + 1, y * stride, y * stride + stride);
  }
  return zlib.deflateSync(raw, { level: 9 });
}

/**
 * Encode a packed RGB buffer (3 bytes/pixel) as an 8-bit truecolor PNG.
 * @param {number} width
 * @param {number} height
 * @param {Uint8Array|Buffer} rgb
 * @returns {Buffer}
 */
export function encodePNG(width, height, rgb) {
  return Buffer.concat([
    SIGNATURE,
    chunk("IHDR", ihdr(width, height)),
    chunk("IDAT", compressScanlines(width, height, rgb)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}
