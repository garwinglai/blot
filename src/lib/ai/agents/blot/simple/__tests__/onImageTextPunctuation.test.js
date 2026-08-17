/**
 * On-image copy goes through the same punctuation strip as Meta copy.
 *
 * ⚠️ THE EXPENSIVE SURFACE. sanitizeCopy already enforces this for ad text,
 * deterministically, because the prompt rule is ignored roughly 75% of the time.
 * The words DRAWN INTO THE PICTURE were never routed through it — and they are the
 * costlier half: a rendered em dash is baked into a paid image and can only be
 * removed by generating another one. Live on 2026-08-16 two independent Lolliday
 * runs both drew "Book a Daydream Session — consult fee applies to your event".
 */

import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { stripBannedFromText } from "@/lib/ai/shared/voicePrimitives";

describe("on-image headline punctuation", () => {
  it("turns the live offender into two clean sentences", () => {
    expect(stripBannedFromText("Book a Daydream Session — consult fee applies to your event"))
      .toBe("Book a Daydream Session. Consult fee applies to your event");
  });

  it("leaves clean headlines untouched", () => {
    for (const clean of [
      "Balloons. Florals. Cake. Backdrop. Done.",
      "We handle every detail. You just show up.",
      "Atlanta's most-shared party studio",
    ]) {
      expect(stripBannedFromText(clean)).toBe(clean);
    }
  });

  it("strips semicolons too, since they read the same way", () => {
    expect(stripBannedFromText("Custom parties; zero cookie-cutter"))
      .toBe("Custom parties. Zero cookie-cutter");
  });

  // Source-level, because the tool needs a live model and a database to invoke.
  // It asserts the wiring exists at all — the failure this guards is not the
  // transform being wrong, it is the headline never reaching it, which is
  // exactly how this surface went unprotected while the sibling one was covered.
  it("is actually applied to on_image_text in proposeAdScenes", () => {
    const src = fs.readFileSync(
      path.join(process.cwd(), "src/lib/ai/agents/blot/simple/proposeAdScenes.js"),
      "utf8",
    );
    expect(src).toMatch(/headline:\s*isVideo\s*\?\s*null\s*:\s*\(stripBannedFromText\(/);
    expect(src).toMatch(/import \{ stripBannedFromText \}/);
  });
});
