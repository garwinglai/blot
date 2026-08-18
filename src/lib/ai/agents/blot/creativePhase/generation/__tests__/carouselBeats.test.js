/**
 * The carousel that argued nothing three times.
 *
 * ⚠️ THE REAL SETS. Dogfooded 2026-08-17, four carousels built across three
 * business types, every one of them the same failure:
 *
 *   Blot (saas)       — the SAME split-screen comparison rendered three times,
 *                       differing only in the font on the left column.
 *   NomoHaus (ecom)   — one bed in one empty room, camera pulling back slightly,
 *                       the identical headline burned into all three.
 *   Lolliday (local)  — wide table, close flowers, wide table again.
 *
 * The cards were assigned positionally from a fixed list of camera positions, and
 * a camera move is not an argument. With no separate product to stage, "hero shot
 * of the product" and "the product in real-world use" resolve to one picture.
 *
 * These tests pin the replacement: BEATS, chosen by Blot per angle, validated
 * against the menu this business can actually reach.
 */

import { describe, it, expect } from "vitest";
import {
  resolveBeatSequence,
  beatsForBusinessType,
  ALL_BEAT_NAMES,
  BEATS,
} from "../carouselBeats";

describe("Blot's pick is honoured", () => {
  it("runs the beats it chose, in the order it chose them", () => {
    const seq = resolveBeatSequence({
      chosen: ["hook", "objection", "close"],
      businessType: "saas",
      cardCount: 3,
    });
    expect(seq.map((b) => b.name)).toEqual(["hook", "objection", "close"]);
  });

  it("stages the same beat differently per business", () => {
    const saas = resolveBeatSequence({ chosen: ["solution"], businessType: "saas", cardCount: 1 });
    const ecom = resolveBeatSequence({ chosen: ["solution"], businessType: "ecommerce", cardCount: 1 });
    const local = resolveBeatSequence({ chosen: ["solution"], businessType: "local_service", cardCount: 1 });
    expect(saas[0].scene).not.toBe(ecom[0].scene);
    expect(ecom[0].scene).not.toBe(local[0].scene);
    // The ARGUMENT is universal — a move in an argument means the same thing
    // whatever the company sells. Only the staging differs.
    expect(saas[0].argument).toBe(ecom[0].argument);
  });

  it("carries a copy job with every beat, not just a scene", () => {
    const seq = resolveBeatSequence({ chosen: ["hook", "proof"], businessType: "ecommerce", cardCount: 2 });
    // ⚠️ Both halves or the set repeats itself: a distinct picture carrying the
    // angle's hook is still the same card.
    expect(seq.every((b) => b.scene && b.argument)).toBe(true);
  });
});

describe("the set can never repeat itself", () => {
  it("drops a beat Blot named twice", () => {
    const seq = resolveBeatSequence({
      chosen: ["hook", "hook", "hook"],
      businessType: "ecommerce",
      cardCount: 3,
    });
    expect(new Set(seq.map((b) => b.name)).size).toBe(3);
  });

  it("tops up when Blot named too few, rather than reusing one", () => {
    const seq = resolveBeatSequence({ chosen: ["hook"], businessType: "ecommerce", cardCount: 4 });
    expect(seq).toHaveLength(4);
    expect(new Set(seq.map((b) => b.name)).size).toBe(4);
  });

  it("never returns more cards than asked for", () => {
    const seq = resolveBeatSequence({
      chosen: ALL_BEAT_NAMES,
      businessType: "ecommerce",
      cardCount: 3,
    });
    expect(seq).toHaveLength(3);
  });
});

describe("structure the research is unanimous about", () => {
  // Card 1 has to stop the scroll: a carousel nobody swipes has no second card.
  it("leads with the hook when Blot forgot to", () => {
    const seq = resolveBeatSequence({
      chosen: ["detail", "solution", "close"],
      businessType: "ecommerce",
      cardCount: 3,
    });
    expect(seq[0].name).toBe("hook");
  });

  it("leaves Blot's opener alone when it deliberately led with something else", () => {
    // `hook` is in the pick, just not first — that is a choice, not an omission.
    const seq = resolveBeatSequence({
      chosen: ["problem", "hook", "close"],
      businessType: "saas",
      cardCount: 3,
    });
    expect(seq[0].name).toBe("problem");
  });

  it("puts the close last, where the offer lands", () => {
    const seq = resolveBeatSequence({
      chosen: ["hook", "close", "detail"],
      businessType: "ecommerce",
      cardCount: 3,
    });
    expect(seq[seq.length - 1].name).toBe("close");
  });
});

describe("proof is gated on proof existing", () => {
  // ⚠️ A fabricated review misrepresents a CUSTOMER, and nobody can consent to a
  // made-up one. Same rule the testimonial register runs.
  it("refuses the proof beat when there is nothing real to quote", () => {
    const seq = resolveBeatSequence({
      chosen: ["hook", "proof", "close"],
      businessType: "ecommerce",
      cardCount: 3,
      allowProof: false,
    });
    expect(seq.map((b) => b.name)).not.toContain("proof");
    expect(seq).toHaveLength(3);
  });

  it("allows it when proof exists", () => {
    const seq = resolveBeatSequence({
      chosen: ["hook", "proof", "close"],
      businessType: "ecommerce",
      cardCount: 3,
      allowProof: true,
    });
    expect(seq.map((b) => b.name)).toContain("proof");
  });

  it("keeps proof off the menu entirely when gated", () => {
    expect(beatsForBusinessType("ecommerce", { allowProof: false })).not.toContain("proof");
    expect(beatsForBusinessType("ecommerce", { allowProof: true })).toContain("proof");
  });
});

describe("garbage in never becomes a wasted generation", () => {
  it("ignores names that are not beats", () => {
    const seq = resolveBeatSequence({
      chosen: ["hero shot of the product", "vibes", "close"],
      businessType: "saas",
      cardCount: 2,
    });
    expect(seq).toHaveLength(2);
    expect(ALL_BEAT_NAMES).toEqual(expect.arrayContaining(seq.map((b) => b.name)));
  });

  it("falls back to a real argument when Blot picked nothing", () => {
    const seq = resolveBeatSequence({ chosen: null, businessType: "app", cardCount: 3 });
    expect(seq).toHaveLength(3);
    expect(seq[0].name).toBe("hook");
    // ⚠️ The fallback runs precisely when nothing is known, which is when an
    // unbacked proof card is likeliest. It must not appear here.
    expect(seq.map((b) => b.name)).not.toContain("proof");
  });

  it("stages an unknown business type rather than returning nothing", () => {
    const seq = resolveBeatSequence({ chosen: ["hook"], businessType: "something_new", cardCount: 1 });
    expect(seq[0].scene).toBe(BEATS.hook.scene.ecommerce);
  });
});

describe("the menu itself", () => {
  it("covers every business type for every beat", () => {
    for (const name of ALL_BEAT_NAMES) {
      for (const type of ["ecommerce", "saas", "app", "local_service"]) {
        expect(BEATS[name].scene[type], `${name}/${type}`).toBeTruthy();
      }
    }
  });
});
