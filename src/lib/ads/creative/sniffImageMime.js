/**
 * The image type the BYTES say they are — never what a URL or a database row claims.
 *
 * Why this exists: Meta's CDN serves ad images from paths ending `.png` that are
 * actually JPEG. Anthropic checks the declared media type against the file's magic
 * bytes and rejects the WHOLE request with a 400 that is not retryable, so one
 * mislabelled creative kills the entire chat turn mid-stream and the owner sees
 * nothing come back. Guessing from a file extension is exactly the guess that fails.
 *
 * Returns null when the bytes are not one of the four types the chat models accept.
 * Callers should DROP that image and say so, rather than fall back to a guess —
 * a guess is what 400s.
 *
 * @param {Buffer|Uint8Array} bytes — the head of the file (12 bytes is enough)
 * @returns {"image/jpeg"|"image/png"|"image/gif"|"image/webp"|null}
 */
export function sniffImageMime(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
  if (b.length < 12) return null;

  // JPEG: SOI marker, then any marker byte.
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  // PNG: 8-byte signature.
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image/png";
  // GIF: "GIF8".
  if (b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x38) return "image/gif";
  // WebP: "RIFF" container whose form type is "WEBP".
  if (
    b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 &&
    b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50
  ) return "image/webp";

  return null;
}
