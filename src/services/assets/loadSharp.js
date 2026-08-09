/**
 * Lazy, failure-tolerant accessor for sharp.
 *
 * sharp is a native module: it loads a .node binding which in turn dlopen's
 * libvips out of a separate platform package. When that library is missing from
 * a deployment bundle the failure happens at IMPORT time, so a top-level
 * `import sharp from "sharp"` takes down the whole route — including routes that
 * only reach sharp through a deep import chain and never resize anything. That
 * is how a broken thumbnailer turned GET /api/conversations/[id] into a 500.
 *
 * Importing it lazily keeps the blast radius at the feature that actually needs
 * pixels. Callers get null and degrade (no thumbnail, no screenshot tiles)
 * instead of the request dying before their code runs.
 */

let sharpPromise = null;

/**
 * @returns {Promise<import("sharp")|null>} sharp, or null if it can't load here.
 */
export function loadSharp() {
  // Cache the promise, not the result: one load attempt per process, and
  // concurrent callers share it rather than racing separate imports.
  sharpPromise ??= import("sharp")
    .then((mod) => mod.default ?? mod)
    .catch((err) => {
      console.error("[sharp] native module unavailable, image processing is disabled:", err?.message);
      return null;
    });
  return sharpPromise;
}
