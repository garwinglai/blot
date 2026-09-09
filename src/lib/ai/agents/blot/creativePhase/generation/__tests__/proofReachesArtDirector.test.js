/**
 * THE PROOF GATE WAS COMPUTED AND THROWN AWAY, and the words never travelled at all.
 *
 * `allowProof` has existed since the proof inventory shipped. runBlot and proposeAdScenes
 * both resolved it from owner-stated proof points — and both fed it only to `shotMenu` (the
 * list Blot reads in chat) and to `carouselBeats`. `buildArtDirectorPrompt` had no such
 * parameter, so its own call to registersForBusinessType left it defaulted to true and
 * `proof on the wall` sat on EVERY software brief, including the overwhelming majority of
 * accounts with nothing on file.
 *
 * Two failures came out of that and they compound:
 *
 *   1. The register says "Set ONLY the proof points given to you, word for word" and nothing
 *      above it ever gave one. That is the supply-the-quote-don't-ask-for-one trap, already
 *      documented on the testimonial block in the same file, reintroduced one gate over. A
 *      model asked for a customer count with nothing in front of it writes one.
 *   2. artDirectAd's invented-figure stripper then deleted whatever it wrote — and where the
 *      figure sat inside quotation marks, the emptied-quote rule took the whole clause. So a
 *      proof-led ad came back as a bare field.
 *
 * The mirror-image defect lived in the stripper's allow list: `reviewProof` and the proof
 * points were absent from it, so a REAL customer's real number ("saved 11 hours a week") was
 * classified as invented and cut out of a quote the brief had just ordered set verbatim.
 *
 * These tests fail on the pre-2026-09-08 code in both directions.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { buildArtDirectorPrompt } from "../buildArtDirectorPrompt";

const SAAS = { industry: "B2B SaaS platform" };

describe("the gate reaches the register menu", () => {
  it("drops every credential shot when the owner has stated nothing", () => {
    const brief = buildArtDirectorPrompt({
      hasProductPhoto: false,
      business: SAAS,
      allowProof: false,
    });
    expect(brief).not.toMatch(/proof on the wall/);
    // Gated on the same flag, and for the same reason: two figures side by side cannot be
    // built honestly without figures in hand.
    expect(brief).not.toMatch(/the metric card pair/);
  });

  it("keeps the rest of the software menu intact when proof is closed", () => {
    // ⚠️ A GATE THAT EMPTIES THE MENU IS WORSE THAN THE SHOT IT REMOVED. Closing proof must
    // cost exactly the credential shots and nothing else.
    const brief = buildArtDirectorPrompt({
      hasProductPhoto: false,
      business: SAAS,
      allowProof: false,
    });
    for (const kept of [/one card, close up/, /interface hero/, /layered mockup/, /the workflow/]) {
      expect(brief).toMatch(kept);
    }
  });

  it("offers the credential shots once there is something true to set", () => {
    const brief = buildArtDirectorPrompt({
      hasProductPhoto: false,
      business: SAAS,
      allowProof: true,
      proofPoints: [{ kind: "customer_count", claim: "5,450+ businesses" }],
    });
    expect(brief).toMatch(/proof on the wall/);
  });
});

describe("the words travel with the gate", () => {
  it("prints the owner's proof verbatim rather than asking for some", () => {
    const brief = buildArtDirectorPrompt({
      hasProductPhoto: false,
      business: SAAS,
      allowProof: true,
      proofPoints: [
        { kind: "customer_count", claim: "5,450+ businesses" },
        { kind: "certification", claim: "SOC 2 Type II" },
      ],
    });
    expect(brief).toMatch(/PROOF THIS ADVERTISER HAS EARNED/);
    expect(brief).toContain("5,450+ businesses");
    expect(brief).toContain("SOC 2 Type II");
    // Rounding is a claim the owner did not make.
    expect(brief).toMatch(/exactly as written/i);
  });

  it("accepts bare strings as well as inventory records", () => {
    const brief = buildArtDirectorPrompt({
      hasProductPhoto: false,
      business: SAAS,
      proofPoints: ["4.9 out of 5 on G2"],
    });
    expect(brief).toContain("4.9 out of 5 on G2");
  });

  it("writes no proof block when there is nothing to put in it", () => {
    // The whole defect in one assertion: a heading with no content under it is an
    // instruction to invent.
    const brief = buildArtDirectorPrompt({ hasProductPhoto: false, business: SAAS });
    expect(brief).not.toMatch(/PROOF THIS ADVERTISER HAS EARNED/);
  });

  it("stays silent when proof exists but the gate is closed", () => {
    const brief = buildArtDirectorPrompt({
      hasProductPhoto: false,
      business: SAAS,
      allowProof: false,
      proofPoints: [{ kind: "badge", claim: "G2 Leader 2026" }],
    });
    expect(brief).not.toMatch(/PROOF THIS ADVERTISER HAS EARNED/);
  });
});

/**
 * The stripper's allow list. artDirectAd removes any figure in the written scene that does
 * not appear in the ad's own facts — which is right, and which was cutting the two kinds of
 * figure that are actually substantiated.
 */
describe("substantiated figures survive the invented-figure stripper", () => {
  const generateObjectWithFallback = vi.fn();

  beforeEach(() => {
    vi.resetModules();
    generateObjectWithFallback.mockReset();
  });

  const runWith = async (scene, args) => {
    vi.doMock("@/lib/ai", () => ({
      generateObjectWithFallback: (...a) => generateObjectWithFallback(...a),
    }));
    generateObjectWithFallback.mockResolvedValue({ object: { image_prompt: scene } });
    const { artDirectAd } = await import("../artDirectAd");
    return artDirectAd(args);
  };

  it("keeps a figure the owner stated as a proof point", async () => {
    const out = await runWith(
      'A flat violet field with "5,450+ businesses" set large across the middle.',
      { proofPoints: [{ kind: "customer_count", claim: "5,450+ businesses" }] },
    );
    expect(out.prompt).toContain("5,450+ businesses");
  });

  it("keeps the number inside a real customer's quote", async () => {
    const out = await runWith(
      'A quote card reading "It saved us 11 hours a week" on a clean field.',
      { reviewProof: { quote: "It saved us 11 hours a week", attribution: "Dana, CTO" } },
    );
    expect(out.prompt).toContain("11 hours");
  });

  it("still strips a figure that came from nowhere", async () => {
    // The guard the two cases above must not weaken: an unsupported performance claim is a
    // Meta policy problem and a lie about the advertiser's own customers.
    const out = await runWith(
      'A dashboard row reading "ROAS 4.1x" beside a status pill.',
      { proofPoints: [{ kind: "customer_count", claim: "5,450+ businesses" }] },
    );
    expect(out.prompt).not.toContain("4.1x");
  });
});
