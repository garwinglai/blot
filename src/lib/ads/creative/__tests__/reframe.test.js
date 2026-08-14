/**
 * The reshape tool lets someone ask for any shape; the model renders a fixed
 * set. Snapping is the seam between those two facts, and getting it wrong is
 * silent — the file comes back a different shape than the label claims.
 */

import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import {
  nearestModelAspect,
  MODEL_ASPECTS,
  reframeInstruction,
  recomposeInstruction,
  VARIANT_ASPECTS,
} from "../reframe";

const SRC = join(process.cwd(), "src");
const read = (p) => readFileSync(join(SRC, p), "utf8");

describe("nearestModelAspect", () => {
  it("returns an exact match for every ratio the model renders", () => {
    for (const label of MODEL_ASPECTS) {
      const [w, h] = label.split(":").map(Number);
      expect(nearestModelAspect(w / h)).toBe(label);
    }
  });

  it("snaps a ratio the model can't render to the closest one it can", () => {
    // 1.91:1 is the Meta link shape and is NOT in the model's set — it used to
    // sit in the reshape menu and come back as a 16:9 file labelled 1.91:1.
    expect(nearestModelAspect(1.91)).toBe("16:9");
  });

  it("is scale-symmetric: portrait and landscape snap as mirror images", () => {
    expect(nearestModelAspect(9 / 16)).toBe("9:16");
    expect(nearestModelAspect(16 / 9)).toBe("16:9");
    // Just off square in each direction stays on its own side.
    expect(nearestModelAspect(0.99)).toBe("1:1");
    expect(nearestModelAspect(1.01)).toBe("1:1");
  });

  it("rejects a ratio that isn't a positive number", () => {
    expect(nearestModelAspect(0)).toBeNull();
    expect(nearestModelAspect(-2)).toBeNull();
    expect(nearestModelAspect(NaN)).toBeNull();
    expect(nearestModelAspect(undefined)).toBeNull();
    expect(nearestModelAspect("wide")).toBeNull();
  });

  it("covers the placement variants the approved-creative path reframes into", () => {
    for (const aspect of VARIANT_ASPECTS) expect(MODEL_ASPECTS).toContain(aspect);
  });
});

describe("reframeInstruction", () => {
  it("names the target ratio and asks for the same photo, not a new one", () => {
    const text = reframeInstruction("9:16");
    expect(text).toContain("9:16");
    expect(text.toLowerCase()).toContain("outpaint");
    expect(text).toMatch(/SAME photo/);
  });

  it("still reads as an instruction for a ratio with no written description", () => {
    expect(reframeInstruction("21:9")).toContain("21:9 format");
  });
});

describe("recomposeInstruction", () => {
  it("grants the one thing the locked version withholds: moving and resizing", () => {
    const text = recomposeInstruction("9:16");
    expect(text).toMatch(/Resize and reposition/i);
    // And the locked version still withholds it, or the split means nothing.
    expect(reframeInstruction("9:16")).toMatch(/do not redraw, replace, move/i);
  });

  it("pins identity in exchange — the product, the logo, and the words", () => {
    const text = recomposeInstruction("4:5");
    expect(text).toMatch(/same product/i);
    expect(text).toMatch(/same logo reproduced exactly/i);
    expect(text).toMatch(/spelled exactly/i);
    expect(text).toContain("4:5");
  });
});

/**
 * The split is only worth anything if it stays split. An approved ad's placement
 * variants render with nobody watching, so they keep the locked instruction; the
 * canvas tool has an owner and an undo stack, so it recomposes. Swapping either
 * one is a product decision, and the symptom of doing it by accident is a
 * redrawn product on a live ad — invisible to every other test here.
 */
describe("which instruction each caller uses", () => {
  const AUTOMATED = [
    "app/api/cohort-drafts/[planId]/rows/[adIndex]/reframe/route.js",
    "app/api/cohort-drafts/[planId]/use-creative/route.js",
  ];

  it("keeps the approved ad's placement variants on the LOCKED instruction", () => {
    for (const path of AUTOMATED) {
      const source = read(path);
      expect(source, `${path} should reframe`).toMatch(/reframeInstruction/);
      expect(source, `${path} must not recompose an approved ad`).not.toMatch(/recomposeInstruction/);
    }
  });

  it("puts the canvas reshape tool on the RECOMPOSE instruction", () => {
    const source = read("app/api/canvas/edit/route.js");
    expect(source).toMatch(/recomposeInstruction/);
  });
});
