/**
 * A DEPICTED SCREEN COULD ONLY EVER HOLD CHROME, and that beat the owner's own lock.
 *
 * Dogfooded 2026-09-08. The ask was "show a phone with an AI generated ad creative for a
 * product". It went in through `userScene`, under the heading that says everything named must
 * appear exactly as described — the strongest instruction the brief has. The phone came back
 * carrying a dashboard: a status pill reading "Active", a progress row, a bar chart.
 *
 * That is obedience, not disobedience. The interface-content rule enumerates what a screen
 * contains and every item on it is furniture, so the brief had a complete vocabulary for
 * chrome and none at all for a screen showing a picture. The most specific rule won, which is
 * what happens every time in this file.
 *
 * Two fixes, tested here:
 *   1. The brief now says a screen can hold a picture, unconditionally — an ecommerce ad
 *      showing the product's own page and a service ad showing a confirmed booking need it
 *      exactly as much as a software one.
 *   2. A new image role, `screenImageUrl`, puts the owner's REAL picture on that screen. It
 *      is neither a product image (identity-locked as the subject) nor a style reference
 *      (never reaches the image model at all), which is why neither could carry it.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { buildArtDirectorPrompt } from "../buildArtDirectorPrompt";

const briefFor = (industry, extra = {}) => buildArtDirectorPrompt({
  hasProductPhoto: false,
  business: { industry },
  ...extra,
});

describe("a screen can hold a picture, not only chrome", () => {
  // ⚠️ EVERY BUSINESS TYPE, because this is not a software idea. The rule sits outside the
  // saas/app branch on purpose and a regression would silently re-narrow it.
  for (const [label, industry] of [
    ["saas", "B2B SaaS platform"],
    ["app", "mobile app"],
    ["ecommerce", "Pet supplies ecommerce"],
    ["local service", "plumbing services"],
  ]) {
    it(`tells the art director a screen may show a picture for ${label}`, () => {
      // ⚠️ REWORDED 2026-09-08. The first version of this rule was a sentence appended AFTER
      // the chrome paragraph, and it LOST to it live — the chrome rule is longer, carries
      // worked examples and came first. It is now one branch with an explicit choice, so the
      // assertion follows the branch rather than the old sentence.
      const brief = briefFor(industry);
      expect(brief).toMatch(/shows ONE of two things, and you say which/);
      expect(brief).toMatch(/If it is a PICTURE:/);
    });
  }

  it("keeps the chrome vocabulary rather than replacing it", () => {
    // The old rule is right and is why invented dashboards stopped carrying fake metrics.
    // The defect was that it was the ONLY answer, not that it was the wrong one.
    const brief = briefFor("B2B SaaS platform");
    expect(brief).toMatch(/a status pill reading "Active"/);
    expect(brief).toMatch(/at most FOUR short strings/);
  });

  it("directs the nested picture rather than capping its words", () => {
    /**
     * ⚠️ THE CAP WAS REPLACED, DELIBERATELY, AND THIS GUARDS AGAINST IT COMING BACK.
     *
     * The first fix said the nested picture carries "at most one short line of its own".
     * Live, it came back with three lines of body copy over a stock photo — technically
     * shortish, and useless. A cap says what not to exceed; it never says what to make. What
     * works is the thing the OUTER ad already gets: a description of what a good one looks
     * like. Full coverage of the replacement lives in evidenceBeforeFormat.test.js.
     */
    const brief = briefFor("B2B SaaS platform");
    expect(brief).not.toMatch(/at most one short line of its own/);
    // ⚠️ AND THE REPLACEMENT ITSELF WAS WRONG ONCE. "One dominant line set large, one image"
    // named a container and the model drew an empty rectangle. What holds is a description of
    // what the picture DEPICTS. Full coverage in evidenceBeforeFormat.test.js.
    expect(brief).toMatch(/describe what that picture DEPICTS/);
  });
});

describe("the owner's own picture, placed on a depicted screen", () => {
  it("says nothing when no such image was attached", () => {
    expect(briefFor("B2B SaaS platform")).not.toMatch(/PUT ON A SCREEN/);
  });

  it("claims its image by role rather than by an ordinal that would go stale", () => {
    // ⚠️ The attachment list varies (nought to two product photos, this, then the logo), so
    // any ordinal written here breaks the moment a caller attaches a different number of
    // things. The logo keeps "LAST", which is the one ordinal in the file.
    const brief = briefFor("B2B SaaS platform", { hasScreenImage: true });
    expect(brief).toMatch(/\[A PICTURE OF THE OWNER'S TO PUT ON A SCREEN\]/);
    expect(brief).toMatch(/neither the product nor the logo/);
    expect(brief).toMatch(/reproduced exactly as given/);
  });

  it("does not collide with the style reference's LAST-image ordinal", () => {
    const brief = briefFor("B2B SaaS platform", {
      hasScreenImage: true,
      hasStyleReference: true,
    });
    // Both blocks present, and only the style reference claims a position.
    expect(brief).toMatch(/\[A PICTURE OF THE OWNER'S TO PUT ON A SCREEN\]/);
    expect(brief).toMatch(/The LAST image provided is a picture whose look/);
    expect(brief.match(/The LAST image/g) || []).toHaveLength(1);
  });

  it("leaves the frame around the picture to the art director", () => {
    // The picture is reproduced; the ad it sits inside is still designed. Without this the
    // block reads as an instruction to output the attachment.
    const brief = briefFor("B2B SaaS platform", { hasScreenImage: true });
    expect(brief).toMatch(/is yours to design/);
  });
});

describe("the screen image reaches the image model, unlike a style reference", () => {
  const generateObjectWithFallback = vi.fn();

  beforeEach(() => {
    vi.resetModules();
    generateObjectWithFallback.mockReset();
  });

  const run = async (args) => {
    vi.doMock("@/lib/ai", () => ({
      generateObjectWithFallback: (...a) => generateObjectWithFallback(...a),
    }));
    generateObjectWithFallback.mockResolvedValue({
      object: { image_prompt: "A hand holds a phone showing the ad, on a pale desk." },
    });
    const { artDirectAd } = await import("../artDirectAd");
    const out = await artDirectAd(args);
    return { out, call: generateObjectWithFallback.mock.calls[0][1] };
  };

  it("shows the picture to the art director so it can compose around it", async () => {
    const { call } = await run({ screenImageUrl: "https://creative.png" });
    const images = call.messages[0].content.filter((c) => c.type === "image").map((c) => c.image);
    expect(images).toContain("https://creative.png");
  });

  it("does not turn the screen picture into the identity-locked product", async () => {
    // ⚠️ THE WHOLE REASON THIS IS A SEPARATE INPUT. Passed as a product image it would be
    // locked as the SUBJECT of the ad, and generate_ad's schema says so outright: whatever
    // is in that list "gets rendered as the product".
    const { out } = await run({ screenImageUrl: "https://creative.png" });
    expect(out.prompt).not.toMatch(/Keep .* shown in the provided image exactly as it is/);
  });

  it("still locks a real product when one is attached alongside", async () => {
    const { out } = await run({
      screenImageUrl: "https://creative.png",
      productImageUrls: ["https://product.png"],
    });
    expect(out.prompt).toMatch(/exactly as it is/);
  });
});
