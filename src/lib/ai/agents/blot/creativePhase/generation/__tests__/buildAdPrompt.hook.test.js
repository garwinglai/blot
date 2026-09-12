import { describe, it, expect } from "vitest";
import { buildAdPrompt } from "../buildAdPrompt";

const CTX = {
  business: { industry: "Pets & Animals" },
  brand: { value_props: ["washable"], words_to_avoid: [] },
  product: { title: "Ellie Pad" },
  voice_anchors: [],
  gaps: [],
};
const ANGLE = { label: "Looks like it belongs", angle_strategy: "identity", awareness_level: "solution_aware" };

describe("buildAdPrompt — hook execution (source of truth, not regeneration)", () => {
  it("carries the per-ad directedHook and forbids swapping it", () => {
    const p = buildAdPrompt({ ctx: CTX, angle: ANGLE, adIndex: 0, directedHook: "Why does every pee pad look like a hospital supply?" });
    expect(p).toContain("Why does every pee pad look like a hospital supply?");
    expect(p).toMatch(/DELIVER its argument, do not invent a new one/i);
    expect(p).toMatch(/do NOT swap it for a different hook move/i);
    // The generic hook-move menu is replaced when a hook is given.
    expect(p).not.toMatch(/hook moves — the HOOK slot must pick exactly ONE/i);
  });

  /**
   * ⚠️ THE BUG THIS PAIR EXISTS FOR. The hook is also the line burned into the
   * picture, and the prompt used to order the body to open on it and every alternate
   * to open on it too. Live 2026-09-10 all four bodies began "$3k/month for someone
   * to run your Meta ads. Or $59." — the exact words in the image — spending 50 of
   * 125 visible characters on something the reader was already looking at.
   */
  it("stops the body opening on a hook that is already on the picture", () => {
    const p = buildAdPrompt({ ctx: CTX, angle: ANGLE, adIndex: 0, directedHook: "Or $59.", hookIsOnImage: true });
    expect(p).toMatch(/ALREADY ON THE PICTURE/i);
    expect(p).toMatch(/START WHERE IT LEAVES OFF/i);
    expect(p).not.toMatch(/must still open on/i);
  });

  it("still opens on the hook when nothing carries it on the image", () => {
    const p = buildAdPrompt({ ctx: CTX, angle: ANGLE, adIndex: 0, directedHook: "Or $59.", hookIsOnImage: false });
    expect(p).toMatch(/Open the body on this hook/i);
    expect(p).toMatch(/must still open on/i);
    expect(p).not.toMatch(/ALREADY ON THE PICTURE/i);
  });

  it("falls back to the angle's approved hook when no per-ad hook was authored", () => {
    const p = buildAdPrompt({ ctx: CTX, angle: { ...ANGLE, hook: "You've spent $400 this year on pee pads" }, adIndex: 0 });
    expect(p).toContain("You've spent $400 this year on pee pads");
  });

  it("uses the generic hook-move menu when there is no hook at all (unchanged behavior)", () => {
    const p = buildAdPrompt({ ctx: CTX, angle: ANGLE, adIndex: 0 });
    expect(p).toMatch(/hook move/i);
    expect(p).not.toMatch(/DELIVER it, do not invent/i);
  });

  it("prefers directedHook over the angle hook when both exist", () => {
    const p = buildAdPrompt({
      ctx: CTX,
      angle: { ...ANGLE, hook: "angle-level fallback hook" },
      adIndex: 1,
      directedHook: "the coordinated per-ad hook",
    });
    expect(p).toContain("the coordinated per-ad hook");
    expect(p).not.toContain("angle-level fallback hook");
  });
});

describe("buildAdPrompt — objective posture", () => {
  it("frames the ASK + CTA to a Traffic objective (click, not purchase)", () => {
    const p = buildAdPrompt({
      ctx: { ...CTX, plan: { objective: "TRAFFIC" } },
      angle: ANGLE,
      adIndex: 0,
    });
    expect(p).toContain("This is a Traffic campaign");
    expect(p).toMatch(/what THIS ad must drive/i);
    // CTA guidance is objective-scoped, no buy CTA on traffic.
    expect(p).toMatch(/matched to this Traffic objective/i);
    expect(p).toContain("Never SHOP_NOW");
  });

  it("frames a Leads objective to a signup, not a sale", () => {
    const p = buildAdPrompt({
      ctx: { ...CTX, plan: { objective: "LEADS" } },
      angle: ANGLE,
      adIndex: 0,
    });
    expect(p).toContain("This is a Leads campaign");
    expect(p).toMatch(/SIGN_UP/);
  });

  it("defaults to a Sales posture when the plan has no objective", () => {
    const p = buildAdPrompt({ ctx: CTX, angle: ANGLE, adIndex: 0 });
    expect(p).toContain("This is a Sales campaign");
  });
});
