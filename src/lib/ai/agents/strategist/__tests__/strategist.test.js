/**
 * Strategist prompt — minimal always-on assertions.
 *
 * Path C structural sanity: the system prompt always includes role + number
 * policy + style rules regardless of phase / intent. Phase 10 fixtures will
 * cover full conversation traces against representative user profiles.
 *
 * The prior fixture suite (full-dtc / brand-only / shopify-only / regulated /
 * service-biz) was written against the old tier1/tier2 context shape and was
 * removed in the Phase 7 reshape. Phase 10 will replace them with new
 * fixtures: cold-launch-user / full-dtc-user / regulated-industry-user
 * matching the new context_snapshot shape.
 */

import { describe, it, expect } from "vitest";
import { buildStrategistPrompt } from "../systemPrompt";
import { emptyWorkingDraft } from "../schema";

const minimalContext = {
  context_snapshot: {
    brand_kit: {
      business_name: "Acme Co",
      industry: "Fashion & Apparel",
      business_model: "product",
      aov_cents_default: null,
      margin_pct_default: null,
      learning_signals: null,
      as_of: null,
    },
    shopify: null,
    meta: null,
    benchmarks: null,
    page_context: null,
    setup_state: {
      has_brand_kit: true,
      has_shopify: false,
      has_meta: false,
      has_pixel: false,
      has_business_economics: false,
      product_count: 0,
      asset_count: 0,
    },
    snapshot_at: new Date().toISOString(),
  },
  working_draft: emptyWorkingDraft(),
  discovery_intent: null,
};

describe("buildStrategistPrompt — always-on", () => {
  it("includes role + number policy + style rules", () => {
    const prompt = buildStrategistPrompt({
      context: minimalContext,
      mode: "plan",
      intent: "plan_action",
      phase: "gather",
      gaps: { hard: [], soft: [], info: [], all: [] },
      userMessage: "let's run ads",
    });
    expect(prompt).toContain("You are Blot");
    // Number policy (thin variant): the prompt routes budget math through the
    // deterministic [Budget recommendation] block, not the LLM. Same invariant
    // as the legacy "Numbers in the plan come from a tool call" — different
    // wording. Update both this assertion AND the prompt phrase if you change
    // how the policy is stated.
    expect(prompt).toContain("All budget math comes from the [Budget recommendation] block");
    // Style block hard-bans punctuation that gives away AI-generated tone.
    // Wording locked in `buildOutputFormatBlockThin` — keep this assertion in
    // lockstep so style regressions trip a test, not just a dogfood eyeroll.
    expect(prompt).toContain("HARD BAN on these characters: tilde");
  });

  it("injects phase + intent state hints", () => {
    const prompt = buildStrategistPrompt({
      context: minimalContext, mode: "plan",
      intent: "plan_action", phase: "warnings_review",
      gaps: { hard: [], soft: [], info: [], all: [] },
      userMessage: "ok",
    });
    // Thin variant emits these as plain "PHASE: <name>" / "INTENT: <name>"
    // lines in the state-hint block (was "[CURRENT PHASE: ...]" in legacy).
    expect(prompt).toContain("PHASE: warnings_review");
    expect(prompt).toContain("INTENT: plan_action");
  });

  it("locks down writes for educational intent", () => {
    const prompt = buildStrategistPrompt({
      context: minimalContext, mode: "converse",
      intent: "educational", phase: "gather",
      gaps: { hard: [], soft: [], info: [], all: [] },
      userMessage: "what's a lookalike?",
    });
    // Belt-and-suspenders: the tool registry is the real lockdown (educational
    // intent strips update_*, acknowledge_*, commit_propose, propose_*). The
    // thin variant also states it in the action-policies block. The exact
    // phrasing changed from "READ-ONLY THIS TURN" to "Read-only turn." —
    // assert on the stable substring.
    expect(prompt).toContain("Read-only turn");
    expect(prompt).toContain("Do NOT call update_*");
  });

  // The "AOV/margin per-product cascade" rule was previously enforced via a
  // prompt directive ("TRUNCATED PER-PRODUCT CASCADE ... NEVER fall back to
  // industry priors"). The thin variant removes that directive from the
  // output-format block — the cascade is now enforced *deterministically*
  // by code (sacResolver + computeBudgetRecommendation): if product
  // economics are missing, the cascade returns no_projection and the
  // strategist surfaces a product_pricing card. Behavioral coverage lives
  // in computeBudgetRecommendation.test.js + sacResolver.test.js, which is
  // a stronger guarantee than a prompt-string match.
  //
  // Keeping a placeholder "it.skip" so the intent is documented; deleting
  // the test entirely would lose the signal that this invariant moved
  // from prompt-side to code-side enforcement.
  it.skip("[moved to code] cascade enforces per-product sources, no industry priors", () => {});

  it("surfaces open gaps when present", () => {
    const prompt = buildStrategistPrompt({
      context: minimalContext, mode: "plan",
      intent: "plan_action", phase: "gather",
      gaps: {
        hard: [{ field: "product_id", tier: "HARD", reason: "user must pick" }],
        soft: [],
        info: [],
        all: [{ field: "product_id", tier: "HARD", reason: "user must pick" }],
      },
      userMessage: "ads",
    });
    expect(prompt).toContain("## Open gaps");
    expect(prompt).toContain("[HARD] product_id");
  });
});
