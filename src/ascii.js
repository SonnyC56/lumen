// Turn a packed RGB buffer into a string of truecolor ANSI ASCII — a luminance
// ramp picks the glyph, a 24-bit escape sets its color.
const RAMP = " .,:;irsXA253hMHGS#9B&@";

const luminance = (r, g, b) => (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;

/**
 * @param {number} width
 * @param {number} height
 * @param {Uint8Array} rgb
 * @param {{color?: boolean}} [opts]
 * @returns {string}
 */
export function frameToAnsi(width, height, rgb, opts = {}) {
  const color = opts.color !== false;
  const rows = [];
  for (let j = 0; j < height; j++) {
    let row = "";
    let last = "";
    for (let i = 0; i < width; i++) {
      const o = (j * width + i) * 3;
      const r = rgb[o];
      const g = rgb[o + 1];
      const b = rgb[o + 2];
      const l = luminance(r, g, b);
      const idx = Math.min(RAMP.length - 1, Math.max(0, Math.floor(l * RAMP.length)));
      if (color) {
        const esc = `\x1b[38;2;${r};${g};${b}m`;
        if (esc !== last) {
          row += esc;
          last = esc;
        }
      }
      row += RAMP[idx];
    }
    if (color) row += "\x1b[0m";
    rows.push(row);
  }
  return rows.join("\n");
}
