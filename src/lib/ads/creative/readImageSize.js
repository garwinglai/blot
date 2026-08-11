/**
 * Pixel dimensions from an image file's header bytes.
 *
 * Dep-free on purpose: every format below states its size in the first few
 * dozen bytes, so a range-request prefix is enough and we never download a
 * full-res ad to learn its shape. Covers what actually reaches us — fal
 * returns PNG, Meta ad images are JPEG or WebP.
 *
 * @param {Buffer|Uint8Array} bytes — the head of the file (a few KB is plenty)
 * @returns {{width: number, height: number}|null} null when the format is
 *   unrecognised or the prefix was truncated before the size fields.
 */
export function readImageSize(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
  if (b.length < 16) return null;
  const u16 = (i) => (b[i] << 8) | b[i + 1];
  const u32 = (i) => ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;

  // PNG: 8-byte signature, then the IHDR chunk carries size at a fixed offset.
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) {
    return b.length >= 24 ? size(u32(16), u32(20)) : null;
  }

  // GIF: "GIF8", logical screen descriptor, little-endian.
  if (b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46) {
    return size(b[6] | (b[7] << 8), b[8] | (b[9] << 8));
  }

  // WebP: RIFF container; three sub-formats each state size differently.
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57) {
    const chunk = String.fromCharCode(b[12], b[13], b[14], b[15]);
    if (chunk === "VP8 " && b.length >= 30) return size(u16le(b, 26) & 0x3fff, u16le(b, 28) & 0x3fff);
    if (chunk === "VP8L" && b.length >= 25) {
      const bits = u16le(b, 21) | (b[23] << 16) | (b[24] << 24);
      return size((bits & 0x3fff) + 1, ((bits >> 14) & 0x3fff) + 1);
    }
    if (chunk === "VP8X" && b.length >= 30) {
      return size(u24le(b, 24) + 1, u24le(b, 27) + 1);
    }
    return null;
  }

  // JPEG: walk the marker chain to the start-of-frame, which states the size.
  // Markers other than SOF carry a big-endian length we skip over.
  if (b[0] === 0xff && b[1] === 0xd8) {
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) { i += 1; continue; }
      const marker = b[i + 1];
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
        return size(u16(i + 7), u16(i + 5));
      }
      if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { i += 2; continue; }
      i += 2 + u16(i + 2);
    }
  }
  return null;
}

const u16le = (b, i) => b[i] | (b[i + 1] << 8);
const u24le = (b, i) => b[i] | (b[i + 1] << 8) | (b[i + 2] << 16);
const size = (width, height) =>
  Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0 ? { width, height } : null;
