/**
 * Lazy, failure-tolerant accessor for node-canvas.
 *
 * Same hazard as sharp, same treatment (see services/assets/loadSharp.js): canvas is a
 * native module that dlopen's its own libraries, so a top-level
 * `import { createCanvas } from "canvas"` fails at IMPORT time when those are missing from
 * a deployment bundle — taking down the whole route, including requests that never draw a
 * pixel. Importing it lazily keeps the blast radius at the feature that needs it: callers
 * get null and degrade (a clip without its text plate) instead of a 500.
 */

let canvasPromise = null;

/**
 * @returns {Promise<typeof import("canvas")|null>} the canvas module, or null if it can't
 *   load in this environment.
 */
export function loadCanvas() {
  // Cache the PROMISE, not the result: one load attempt per process, and concurrent
  // callers share it instead of racing separate imports.
  canvasPromise ??= import("canvas")
    .then((mod) => mod.default ?? mod)
    .catch((err) => {
      console.error("[canvas] native module unavailable, text plates are disabled:", err?.message);
      return null;
    });
  return canvasPromise;
}
