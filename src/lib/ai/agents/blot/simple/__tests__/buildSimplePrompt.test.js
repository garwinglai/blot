import { describe, it, expect, afterEach } from "vitest";
import { buildSimplePrompt } from "../buildSimplePrompt";

// The prompt's static instructions already reference "[ACTIVE PRODUCT]", so we
// assert on the RENDERED block's unique content (the id line + its header phrase),
// not the bare tag.
const HEADER = "product in focus for this conversation";

describe("buildSimplePrompt — [ACTIVE PRODUCT] block", () => {
  it("renders the active product's id + title so a product tagged earlier carries forward", () => {
    const out = buildSimplePrompt({
      activeProduct: { id: "11111111-1111-1111-1111-111111111111", title: "Ellie Pad" },
    });
    expect(out).toContain(HEADER);
    expect(out).toContain("Ellie Pad (11111111-1111-1111-1111-111111111111)");
  });

  it("renders the id even when the title is unknown", () => {
    const out = buildSimplePrompt({
      activeProduct: { id: "22222222-2222-2222-2222-222222222222", title: null },
    });
    expect(out).toContain(HEADER);
    expect(out).toContain("(22222222-2222-2222-2222-222222222222)");
  });

  it("omits the rendered block when there is no active product", () => {
    const out = buildSimplePrompt({ activeProduct: null });
    expect(out).not.toContain(HEADER);
  });
});

describe("buildSimplePrompt — format is not hard-gated (full prompt)", () => {
  // These assert on the FULL prompt's phrasing, so pin the flag off — lean is
  // now the default.
  afterEach(() => {
    delete process.env.LEAN_PROMPT_ENABLED;
  });

  it("emphasizes the @ picker as a chip affordance, not a buried clause", () => {
    process.env.LEAN_PROMPT_ENABLED = "false";
    const out = buildSimplePrompt({});
    expect(out).toContain("renders as a tappable chip");
  });

  it("no longer forces a prose-only reply after the plan (brevity is a content rule)", () => {
    process.env.LEAN_PROMPT_ENABLED = "false";
    const out = buildSimplePrompt({});
    expect(out).not.toContain("write ONE short paragraph");
    expect(out).toContain("CONTENT rule, not a format one");
  });
});

describe("buildSimplePrompt — lean prompt flag", () => {
  afterEach(() => {
    delete process.env.LEAN_PROMPT_ENABLED;
  });

  it("swaps in a meaningfully smaller prompt than the full fallback", () => {
    process.env.LEAN_PROMPT_ENABLED = "false";
    const full = buildSimplePrompt({});
    process.env.LEAN_PROMPT_ENABLED = "true";
    const lean = buildSimplePrompt({});
    // The diet targets ~40% off — assert the lean prompt is at least 25% smaller.
    expect(lean.length).toBeLessThan(full.length * 0.75);
  });

  it("lean is now the default; the silence-default (choppiness fix) is lean-only", () => {
    // Default (no env var) is lean.
    delete process.env.LEAN_PROMPT_ENABLED;
    expect(buildSimplePrompt({})).toContain("gather silently, answer once");
    process.env.LEAN_PROMPT_ENABLED = "false";
    const full = buildSimplePrompt({});
    expect(full).not.toContain("gather silently, answer once");
  });

  it("preserves load-bearing judgment in the lean prompt", () => {
    process.env.LEAN_PROMPT_ENABLED = "true";
    const lean = buildSimplePrompt({});
    // math-wins, budget gate, funnel diagnosis, ground-before-speak, HITL
    expect(lean).toContain("STATE THE CALL");
    expect(lean).toContain("budget_origin");
    expect(lean).toContain("GROUND EVERY NUMBER");
    expect(lean).toContain("check first, then speak once");
  });
});
