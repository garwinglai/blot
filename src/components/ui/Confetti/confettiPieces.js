/**
 * Shape + motion data for the one-time welcome rain.
 *
 * Two kinds of piece. "blob" is one of the blob variations drawn as a CSS mask
 * rather than an <img>, so the same black SVG can be filled with any brand
 * token (tinting with a filter, the trick BlobbyHeader uses, only gets you one
 * color). "mark" is the Blot logo itself, rendered as a real image — its eyes
 * are cream paths on the dark body, and an alpha mask would flatten those into
 * a plain silhouette, i.e. just another blob.
 */
const BLOBS = [
  "/blobs/Blob_1.svg",
  "/blobs/Blob_3.svg",
  "/blobs/Blob_2.svg",
  "/blobs/Blob_5.svg",
  "/blobs/Blob_4.svg",
];

const COLORS = ["var(--color-plum)", "var(--color-grape)", "var(--color-apricot)"];

const rand = (min, max) => min + Math.random() * (max - min);

// Longest piece clears the screen at delay(max) + duration(max), plus a beat.
export const CONFETTI_MS = 5600;

export function buildPieces(count = 22) {
  return Array.from({ length: count }, (_, i) => {
    const isMark = i % 4 === 0;
    return {
      id: i,
      isMark,
      blob: BLOBS[i % BLOBS.length],
      color: COLORS[i % COLORS.length],
      left: rand(2, 94),
      size: isMark ? rand(22, 38) : rand(14, 34),
      drift: rand(-70, 70),
      tilt: rand(-40, 40),
      spin: rand(-220, 220),
      peak: isMark ? rand(0.75, 1) : rand(0.45, 0.8),
      delay: i * 0.06 + rand(0, 0.4),
      duration: rand(2.4, 3.6),
    };
  });
}
