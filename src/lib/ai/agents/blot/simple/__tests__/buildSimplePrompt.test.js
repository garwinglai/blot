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

describe("buildSimplePrompt — [ADDING AN AD SET] block", () => {
  it("includes the strategist flow + shared gather guidance when a plan is in scope", () => {
    const out = buildSimplePrompt({ plan: { objective: "OUTCOME_SALES" } });
    expect(out).toContain("[ADDING AN AD SET");
    // The shared creative-gather guidance is embedded (not duplicated).
    expect(out).toContain("[GATHERING THE ADS' CREATIVE");
    expect(out).toContain("ASK FOR THEIR IDEAS FIRST");
    expect(out).toContain("ALWAYS ASK ABOUT THEIR CREATIVES");
  });

  it("omits the block on analyze turns (that route manages a live campaign, not plan edits)", () => {
    const out = buildSimplePrompt({ plan: { objective: "OUTCOME_SALES" }, mode: "analyze" });
    expect(out).not.toContain("[ADDING AN AD SET");
  });

  it("omits the block when there is no plan in scope", () => {
    const out = buildSimplePrompt({ plan: null });
    expect(out).not.toContain("[ADDING AN AD SET");
  });
});

describe("buildSimplePrompt — [INSTANT FORM] block", () => {
  it("prompts to create a form for a leads plan set to Instant Form", () => {
    const out = buildSimplePrompt({ plan: { objective: "OUTCOME_LEADS", lead_conversion_location: "INSTANT_FORM" } });
    expect(out).toContain("[INSTANT FORM]");
    expect(out).toContain("privacy policy URL");
    expect(out).toContain("create_lead_form");
  });

  it("switches to the set-up message once the form spec has a privacy policy", () => {
    const out = buildSimplePrompt({
      plan: {
        objective: "OUTCOME_LEADS", lead_conversion_location: "INSTANT_FORM",
        lead_form_spec: { name: "Demo", privacyPolicyUrl: "https://example.com/privacy" },
      },
    });
    expect(out).toContain("has its Instant Form set up");
    expect(out).toContain("Demo");
  });

  it("omits the block for website leads and non-leads plans", () => {
    expect(buildSimplePrompt({ plan: { objective: "OUTCOME_LEADS", lead_conversion_location: "WEBSITE" } })).not.toContain("[INSTANT FORM]");
    expect(buildSimplePrompt({ plan: { objective: "OUTCOME_SALES" } })).not.toContain("[INSTANT FORM]");
    expect(buildSimplePrompt({ plan: null })).not.toContain("[INSTANT FORM]");
  });
});

describe("buildSimplePrompt — [SHARED IMAGES] block", () => {
  const AD_ID = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
  const RAW_ID = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";

  it("surfaces a finished ad's real angle so the ad's angle can follow the image", () => {
    const out = buildSimplePrompt({
      sharedImages: [
        { asset_id: AD_ID, ad_ready: true, depicts: "a pile of disposable pads vs one reusable", leads_with: "cost vs disposables" },
      ],
    });
    expect(out).toContain("[SHARED IMAGES]");
    expect(out).toContain(AD_ID);
    expect(out).toContain("FINISHED AD");
    expect(out).toContain("cost vs disposables");
    // the alignment rule that fixes the blind-angle bug
    expect(out).toMatch(/never assign an unrelated angle/i);
  });

  it("marks a raw image as build-around (seed / like_this), not a finished ad", () => {
    const out = buildSimplePrompt({
      sharedImages: [{ asset_id: RAW_ID, ad_ready: false, image_kind: "lifestyle", depicts: "product on a shelf" }],
    });
    expect(out).toContain(RAW_ID);
    expect(out).toContain("raw image");
    // its line is NOT marked runnable-as-is (that per-line marker is drop-in only)
    expect(out).not.toContain("runnable as-is (drop_in)");
  });

  it("lets an explicit 'use this' override the default read to drop_in — even for a plain photo (no forced regenerate)", () => {
    const out = buildSimplePrompt({
      sharedImages: [{ asset_id: RAW_ID, ad_ready: false, image_kind: "lifestyle", depicts: "the bed in a bright room" }],
    });
    // the user's words win — drop_in is allowed for a plain photo when asked
    expect(out).toMatch(/user'?s words win/i);
    expect(out).toMatch(/plain product or lifestyle photo CAN be dropped in/i);
    // the old hard block that caused the regression is gone
    expect(out).not.toMatch(/NEVER drop_in a bare product or lifestyle photo/i);
  });

  it("omits the injected vision block when no images were shared", () => {
    // The static build guidance references "[SHARED IMAGES]" by name, so assert on
    // the injected block's own content (its header sentence) — that only appears
    // when images were actually shared and described.
    const SENTINEL = "What the user shared this conversation";
    expect(buildSimplePrompt({ sharedImages: [] })).not.toContain(SENTINEL);
    expect(buildSimplePrompt({})).not.toContain(SENTINEL);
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

describe("buildSimplePrompt — THEIR OWN CREATIVES beat (asks about ads, not a product photo)", () => {
  afterEach(() => {
    delete process.env.LEAN_PROMPT_ENABLED;
  });

  for (const variant of ["true", "false"]) {
    it(`asks about finished/reference ADS, never a product photo it already has (lean=${variant})`, () => {
      process.env.LEAN_PROMPT_ENABLED = variant;
      const out = buildSimplePrompt({});
      // The reframed beat leads with the corrected intent.
      expect(out).toContain("ASK ABOUT ADS, NOT A PRODUCT PHOTO");
      // The product image is already the seed — Blot must not re-ask for it here.
      expect(out).toMatch(/already in hand/i);
      expect(out).toMatch(/FINISHED AD/);
      // The old framing that produced the redundant "product photo?" ask is gone.
      expect(out).not.toMatch(/ask whether they already have ads or images/i);
    });
  }
});

describe("buildSimplePrompt — OFFER beat (P3, both variants)", () => {
  afterEach(() => {
    delete process.env.LEAN_PROMPT_ENABLED;
  });

  for (const variant of ["true", "false"]) {
    it(`carries the OFFER beat with both guardrails (lean=${variant})`, () => {
      process.env.LEAN_PROMPT_ENABLED = variant;
      const out = buildSimplePrompt({});
      // The beat exists.
      expect(out).toContain("OFFER");
      // Claims guardrail — propose + confirm, never fabricate.
      expect(out).toMatch(/never fabricate/i);
      // Economics guardrail — offer's margin hit recomputes break-even.
      expect(out).toContain("margin_impact_pct_points");
      expect(out).toMatch(/recomputes break-even/i);
      // Optional, not forced.
      expect(out).toMatch(/OPTIONAL|full price/);
      // Upper-funnel carve-out — offer is messaging, no break-even to recompute.
      expect(out).toMatch(/no break-even to recompute/i);
    });
  }
});
