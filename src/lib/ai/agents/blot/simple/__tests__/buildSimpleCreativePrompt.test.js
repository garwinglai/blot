import { describe, it, expect, afterEach } from "vitest";
import { buildSimpleCreativePrompt } from "../buildSimpleCreativePrompt";

describe("buildSimpleCreativePrompt — lean prompt flag", () => {
  afterEach(() => {
    delete process.env.LEAN_PROMPT_ENABLED;
  });

  it("swaps in a smaller creative prompt than the full fallback", () => {
    process.env.LEAN_PROMPT_ENABLED = "false";
    const full = buildSimpleCreativePrompt({});
    process.env.LEAN_PROMPT_ENABLED = "true";
    const lean = buildSimpleCreativePrompt({});
    expect(lean.length).toBeLessThan(full.length);
  });

  it("preserves the load-bearing creative-phase behavior in the lean prompt", () => {
    process.env.LEAN_PROMPT_ENABLED = "true";
    const lean = buildSimpleCreativePrompt({});
    // image-first, the angle-count ceilings, diversity, consent-gated lock,
    // one-at-a-time build with a review pause, the fill-the-rest bulk yes.
    expect(lean).toContain("IMAGE-FIRST");
    expect(lean).toContain("DECIDE HOW MANY ANGLES");
    expect(lean).toContain("DIVERSITY IS LOAD-BEARING");
    expect(lean).toContain("LOCK ONLY WITH EXPLICIT AGREEMENT");
    expect(lean).toContain("PAUSE AFTER EACH COMMIT");
    expect(lean).toContain("generate_remaining_creatives");
    // uses the lean voice, not the full one
    expect(lean).toContain("embedded operator");
  });

  it("uses the full creative prompt when the flag is forced off", () => {
    process.env.LEAN_PROMPT_ENABLED = "false";
    const full = buildSimpleCreativePrompt({});
    expect(full).toContain("TAKE STOCK, IMAGE-FIRST");
  });
});
