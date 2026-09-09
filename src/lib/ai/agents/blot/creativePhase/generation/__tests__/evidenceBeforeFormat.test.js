/**
 * THE MISSING STEP BETWEEN "WHAT THIS BUSINESS IS" AND "WHICH SHOT".
 *
 * Every register on the shot menu is a way to FRAME evidence, and the menu presumes the
 * evidence is already known. It never was. So the art director picked a format and then
 * invented something to put in it, and invented evidence is generic — live 2026-09-08, a Blot
 * ad's phone carried a stock outdoor-dining photo captioned "Drive more conversions with less
 * effort. Let AI optimize your performance automatically." That is a sentence any adtech
 * company could run, inside an ad whose claim is that this one makes good ads.
 *
 * Three fixes, all tested here:
 *   1. The evidence is decided BEFORE the format, in its own block above the menu, and
 *      committed to in a schema key placed first.
 *   2. A nested artefact gets real art direction rather than a word cap, because when the
 *      product's output is what is being sold, a weak example argues against the claim.
 *   3. The picture rule and the chrome rule became ONE branch with an explicit choice. As two
 *      competing sentences the chrome rule won twice, including against the fix.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { buildArtDirectorPrompt, } from "../buildArtDirectorPrompt";
import { artDirectionSchema } from "../artDirectAd";

const briefFor = (industry) => buildArtDirectorPrompt({
  hasProductPhoto: false,
  business: { industry },
});

describe("the evidence is settled before the format", () => {
  it("asks for it above the shot menu, not after it", () => {
    const brief = briefFor("B2B SaaS platform");
    const evidenceAt = brief.indexOf("[WHAT THIS BUSINESS CAN PUT IN FRONT OF A BUYER]");
    const menuAt = brief.indexOf("[PICK HOW THE PICTURE ARGUES]");
    expect(evidenceAt).toBeGreaterThan(-1);
    expect(menuAt).toBeGreaterThan(-1);
    // ⚠️ ORDER IS THE MECHANISM. Below the menu this is one more consideration competing with
    // fifteen named formats, and the specific earlier instruction wins every time in this file.
    expect(evidenceAt).toBeLessThan(menuAt);
  });

  it("frames the menu as how to SHOW the evidence rather than a replacement for it", () => {
    const brief = briefFor("B2B SaaS platform");
    expect(brief).toMatch(/The menu below is how you FRAME that thing/);
    expect(brief).toMatch(/not a substitute for having one/);
  });

  it("names the made thing as the usual answer when the product makes something", () => {
    // The generalisation of the owner's read: the strong part of "a good ad inside a phone" is
    // that the ad it MADE is the evidence, not that a phone is in the frame.
    expect(briefFor("B2B SaaS platform")).toMatch(/the made thing is usually it/);
  });

  it("asks every business type, not just software", () => {
    for (const industry of ["Pet supplies ecommerce", "plumbing services", "mobile app"]) {
      expect(briefFor(industry)).toMatch(/WHAT THIS BUSINESS CAN PUT IN FRONT OF A BUYER/);
    }
  });

  it("puts evidence FIRST in the schema so it is settled before the scene", () => {
    // Schema key order decides what a model commits to first. If image_prompt came first the
    // scene would be written and the evidence back-filled to match it, which is the accident
    // this replaces.
    const keys = Object.keys(artDirectionSchema.shape);
    expect(keys[0]).toBe("evidence");
    expect(keys).toContain("image_prompt");
  });

  it("keeps the evidence field loose enough not to fail the whole object", () => {
    // ⚠️ The documented failure is a TIGHT cap tripping and losing the prompt with it.
    const field = artDirectionSchema.shape.evidence;
    expect(field.safeParse("x".repeat(200)).success).toBe(true);
    expect(field.safeParse("").success).toBe(true);
  });
});

describe("a screen shows a picture OR chrome, decided out loud", () => {
  it("makes it one choice rather than two competing rules", () => {
    const brief = briefFor("B2B SaaS platform");
    expect(brief).toMatch(/shows ONE of two things, and you say which/);
    expect(brief).toMatch(/If it is a PICTURE:/);
    expect(brief).toMatch(/If it is CHROME:/);
  });

  it("no longer states the picture rule twice", () => {
    // The first fix appended a picture sentence AFTER the chrome paragraph and lost to it.
    // Two statements of the same rule is the condition that produced the loss.
    const brief = briefFor("B2B SaaS platform");
    expect(brief).not.toMatch(/A screen can hold a PICTURE as well as chrome/);
    expect(brief.match(/If it is a PICTURE:/g) || []).toHaveLength(1);
  });

  it("keeps the chrome rule intact inside its branch", () => {
    // The chrome rule is right and is why invented dashboards stopped carrying fake metrics.
    // It just must not win by default.
    const brief = briefFor("B2B SaaS platform");
    expect(brief).toMatch(/a status pill reading "Active"/);
    expect(brief).toMatch(/at most FOUR short strings/);
  });
});

describe("the nested artefact is directed, not merely capped", () => {
  it("asks what the nested picture DEPICTS rather than naming a container", () => {
    /**
     * ⚠️⚠️ THE REGRESSION THIS GUARDS, and it shipped once. The rule used to read "one
     * dominant line set large, one image, and nothing else". "One image" names a CONTAINER
     * and specifies nothing to put in it, so the model drew the container: live, the phone in
     * a Blot ad came back with a headline, an EMPTY coloured rectangle where the picture
     * belongs, and a button. Owner: "I asked for a product image, not a text block and a CTA."
     *
     * Same family as the "Progress bar" caption and the "Campaign name" form label already
     * recorded in buildArtDirectorPrompt. The fix that works here is always the same one:
     * describe the content, never the slot.
     */
    const brief = briefFor("B2B SaaS platform");
    expect(brief).toMatch(/describe what that picture DEPICTS/);
    expect(brief).toMatch(/its subject, its setting, its light/);
    // The slot phrasing must not come back.
    expect(brief).not.toMatch(/one dominant line set large, one image/);
  });

  it("makes the art director choose a concrete subject for the demonstration", () => {
    // A demonstration with nothing specific to demonstrate is what produced the empty box.
    const brief = briefFor("B2B SaaS platform");
    expect(brief).toMatch(/a demonstration OF/);
    expect(brief).toMatch(/choose a specific thing for it to show/);
  });

  it("names a photograph alone as the strongest version", () => {
    // The owner wanted a product image on that phone, not a miniature layout. A picture with
    // no chrome on it is both the better ad and the one that renders without garbling.
    expect(briefFor("B2B SaaS platform")).toMatch(/a photograph and nothing else/);
  });

  it("never names the failure it is trying to avoid", () => {
    // ⚠️ "not a placeholder" was in the first version and a placeholder is exactly what came
    // back. This file's oldest rule: a named prohibition summons the thing.
    expect(briefFor("B2B SaaS platform")).not.toMatch(/placeholder/i);
  });

  it("keeps the nested words to one line, as hierarchy rather than a cap", () => {
    const brief = briefFor("B2B SaaS platform");
    expect(brief).toMatch(/ONE short line, set large enough to read/);
  });

  it("applies to every business type, not only software", () => {
    for (const industry of ["Pet supplies ecommerce", "plumbing services", "mobile app"]) {
      expect(briefFor(industry)).toMatch(/If it is a PICTURE:/);
    }
  });
});

describe("the shot menu must not override the evidence the art director chose", () => {
  /**
   * ⚠️ FROM A LIVE LOG, 2026-09-08. The art director chose exactly the right evidence and the
   * register overruled it:
   *
   *   evidence: "The finished Meta ad Blot generated for a real campaign — the output card,
   *              NOT the dashboard that made it"   (slot: one card, close up)
   *
   * and the ad came back a dashboard card: "Campaign: Summer Launch", "Audience: Founders ·
   * 25–45", "Spend: $59 / mo", plus a status pill. The register opened "a single piece of real
   * product CHROME", which is a decision about the card's contents rather than about the shot,
   * and the more specific instruction won as it always does here.
   *
   * This matters more than one ad: `one card, close up` is slot 0 for software AND a chat
   * one-off always generates at adIndex 0, so it is the register on nearly every software ad
   * made from chat.
   */
  it("lets the one-card shot hold the product's output, not only its chrome", () => {
    const brief = briefFor("B2B SaaS platform");
    expect(brief).toMatch(/one card, close up/);
    // The mandate that ate the evidence.
    expect(brief).not.toMatch(/a single piece of real product chrome/);
    // What replaced it: the made thing is named as the usually-stronger card.
    expect(brief).toMatch(/show the made thing rather than the screen that made it/);
  });

  it("keeps the discipline that made the one-card shot good", () => {
    // ONE thing, close enough to read, nothing competing. That was never the problem.
    const brief = briefFor("B2B SaaS platform");
    expect(brief).toMatch(/close enough to read and filling most of the frame/);
    expect(brief).toMatch(/nothing competes with it/);
  });
});

describe("the chosen evidence comes back so it can be graded", () => {
  const generateObjectWithFallback = vi.fn();

  beforeEach(() => {
    vi.resetModules();
    generateObjectWithFallback.mockReset();
  });

  it("returns evidence alongside the prompt", async () => {
    vi.doMock("@/lib/ai", () => ({
      generateObjectWithFallback: (...a) => generateObjectWithFallback(...a),
    }));
    generateObjectWithFallback.mockResolvedValue({
      object: {
        evidence: "the finished ad it generated for a coffee brand",
        image_prompt: "A phone on a pale desk showing a finished coffee ad.",
      },
    });
    const { artDirectAd } = await import("../artDirectAd");
    const out = await artDirectAd({});
    // A decision nobody can read is a decision nobody can grade.
    expect(out.evidence).toBe("the finished ad it generated for a coffee brand");
  });
});
