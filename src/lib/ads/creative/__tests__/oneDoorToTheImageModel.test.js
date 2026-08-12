/**
 * THE ARCHITECTURAL INVARIANT: there is exactly one door to an image model.
 *
 * Issue #8's gate only works because renderCreative is the only thing that calls
 * editImage / generateImage. A new call site added anywhere else silently opts out
 * of the approval gate — and the symptom would not be a test failure, it would be
 * a user's credits spent on a picture nobody read the prompt for.
 *
 * That class of regression is invisible to normal unit tests, so this asserts the
 * shape of the tree instead of the behavior of a function.
 *
 * ## If this test fails
 *
 * Route the new call through `renderCreative` from `@/lib/ads/creative/renderCreative`.
 * Do NOT add your file to the allowlist unless the render is genuinely mechanical
 * (a cutout, an upscale, a ratio reframe of an already-approved image) — those are
 * derivative work on pixels the owner has already seen, which is why they are
 * excluded by design rather than by oversight.
 */

import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "fs";
import { join, relative } from "path";

const SRC = join(process.cwd(), "src");

/**
 * Files permitted to reach an image model without going through the spine, each
 * with the reason it is out of scope. Adding an entry here is a product decision,
 * not a formality.
 */
const ALLOWLIST = new Map([
  // The spine itself, and the service layer it is built on.
  ["lib/ads/creative/renderCreative.js", "the spine"],
  // MECHANICAL: no creative decision, nothing for an owner to approve.
  ["lib/ai/agents/blot/imageTools/removeBackground.js", "cutout is mechanical"],
  ["lib/ai/agents/blot/imageTools/upscaleImage.js", "upscale is mechanical"],
  // DERIVATIVE: re-renders an image the owner already approved into another ratio.
  // Gating these would mean approving the same picture three times.
  ["app/api/cohort-drafts/[planId]/rows/[adIndex]/reframe/route.js", "ratio variant of an approved image"],
  ["app/api/cohort-drafts/[planId]/use-creative/route.js", "ratio variants on approval"],
  // DIRECT MANIPULATION: the owner is the author, live, on their own canvas.
  ["app/api/canvas/edit/route.js", "canvas is direct manipulation"],
  ["lib/ai/agents/blot/imageTools/directCanvasEdit.js", "canvas is direct manipulation"],
  // VIDEO: deliberately deferred to v2 (see issue #8, Out of Scope).
  ["lib/ai/agents/blot/imageTools/generateReel.js", "video deferred to v2"],
  ["lib/ai/agents/blot/creativePhase/generation/generateProductMotionVideo.js", "video deferred to v2"],
  // The cutout used to prepare a seed before a gated render.
  ["lib/ai/agents/blot/creativePhase/generation/generateOneCreative.js", "removeBackground only; renders go through the spine"],
]);

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name === "__tests__" || name.startsWith(".")) continue;
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.(js|jsx)$/.test(name)) out.push(full);
  }
  return out;
}

/** Does this file import the image-generating functions from the fal service? */
function importsImageModel(source) {
  // Match the import specifier list for @/services/fal (or a relative ./fal
  // barrel from inside services/fal) and look for the two render entry points.
  const importRe = /import\s*\{([^}]*)\}\s*from\s*["'](?:@\/services\/fal|\.\.?\/(?:services\/)?fal[^"']*)["']/g;
  let m;
  while ((m = importRe.exec(source)) !== null) {
    const names = m[1];
    // ⚠️ generateReel used to be checked HERE, because this was the only gate test
    // and video had no door of its own. It does now (renderVideo), guarded by
    // oneDoorToTheVideoModel — so a video model is that test's business, not this
    // one's. Leaving it here made renderVideo itself read as an offender.
    if (/\beditImage\b/.test(names) || /\bgenerateImage\b/.test(names)) {
      return true;
    }
  }
  return false;
}

describe("one door to the image model", () => {
  const files = walk(SRC)
    // The service layer is the door's hinges, not a caller.
    .filter((f) => !relative(SRC, f).startsWith("services/fal"));

  it("finds a non-trivial number of source files to check", () => {
    // Guards the walker itself: a broken glob would make this suite vacuously green.
    expect(files.length).toBeGreaterThan(200);
  });

  it("no file outside the allowlist calls an image model directly", () => {
    const offenders = [];
    for (const file of files) {
      const rel = relative(SRC, file);
      if (ALLOWLIST.has(rel)) continue;
      if (importsImageModel(readFileSync(file, "utf8"))) offenders.push(rel);
    }
    expect(offenders, `These files bypass the approval gate. Route them through renderCreative:\n  ${offenders.join("\n  ")}`)
      .toEqual([]);
  });

  it("every allowlisted file still exists, so the list can't rot", () => {
    const missing = [...ALLOWLIST.keys()].filter((rel) => {
      try { return !statSync(join(SRC, rel)).isFile(); } catch { return true; }
    });
    expect(missing, `Allowlist entries point at files that no longer exist: ${missing.join(", ")}`).toEqual([]);
  });

  it("the four chat creative tools are NOT allowlisted — they must be gated", () => {
    for (const rel of [
      "lib/ai/agents/blot/imageTools/editImage.js",
      "lib/ai/agents/blot/imageTools/composeImages.js",
      "lib/ai/agents/blot/imageTools/replicateAd.js",
      "lib/ai/agents/blot/imageTools/generateAdImage.js",
    ]) {
      expect(ALLOWLIST.has(rel), `${rel} must not be allowlisted`).toBe(false);
    }
  });
});
