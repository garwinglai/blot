/**
 * THE ARCHITECTURAL INVARIANT: there is exactly one door to a video model.
 *
 * The sibling of oneDoorToTheImageModel. renderVideo's gate only works because it
 * is the only thing that calls generateReel / referenceToVideo. A new call site
 * added anywhere else silently opts out of approval — and the symptom would not be
 * a test failure, it would be a user's credits spent on a clip nobody read.
 *
 * The stakes are higher here than on images. A still is roughly $0.04 and comes
 * back in seconds; a clip is $0.56 to $2.00 and takes minutes. And a speaking clip
 * can carry a claim in AUDIO, which no thumbnail reveals.
 *
 * ## If this test fails
 *
 * Route the new call through `renderVideo` from `@/lib/ads/creative/renderVideo`.
 * Adding a file to the allowlist is a product decision, not a formality: it means
 * asserting that nothing in that render needs the owner's eyes.
 */

import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "fs";
import { join, relative } from "path";

const SRC = join(process.cwd(), "src");

const ALLOWLIST = new Map([
  // The spine itself, and the service layer it is built on.
  ["lib/ads/creative/renderVideo.js", "the spine"],
]);

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) {
      if (name === "__tests__" || name === "node_modules") continue;
      walk(full, out);
    } else if (name.endsWith(".js") || name.endsWith(".jsx")) {
      out.push(full);
    }
  }
  return out;
}

/** Does this file import a video-generating function from the fal service? */
function importsVideoModel(source) {
  // Match the import specifier list for the fal barrel (or a direct module path) and
  // look for the two render entry points. Reads the SPECIFIERS, not the whole file,
  // so a mention in a comment or a same-named local tool factory
  // (createGenerateReelTool) is not mistaken for a call.
  const importRe = /import\s*\{([^}]*)\}\s*from\s*["'](?:@\/services\/fal[^"']*|\.\.?\/(?:services\/)?fal[^"']*)["']/g;
  let m;
  while ((m = importRe.exec(source)) !== null) {
    if (/\bgenerateReel\b/.test(m[1]) || /\breferenceToVideo\b/.test(m[1])) return true;
  }
  return false;
}

describe("one door to the video model", () => {
  const files = walk(SRC)
    // The service layer is the door's hinges, not a caller.
    .filter((f) => !relative(SRC, f).startsWith("services/fal"));

  it("finds a non-trivial number of source files to check", () => {
    // Guards the walker itself: a broken glob would make this suite vacuously green.
    expect(files.length).toBeGreaterThan(200);
  });

  it("nothing outside renderVideo calls a video model directly", () => {
    const offenders = [];
    for (const file of files) {
      const rel = relative(SRC, file);
      if (ALLOWLIST.has(rel)) continue;
      if (importsVideoModel(readFileSync(file, "utf8"))) offenders.push(rel);
    }
    expect(offenders, `These files reach a video model without the gate. Route them through renderVideo:\n  ${offenders.join("\n  ")}`)
      .toEqual([]);
  });
});
