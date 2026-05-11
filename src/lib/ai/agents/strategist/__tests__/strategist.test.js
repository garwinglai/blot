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
    expect(prompt).toContain("Numbers in the plan come from a tool call");
    // Style block hard-bans punctuation that gives away AI-generated tone.
    // Wording locked in `buildOutputFormatBlock` — keep this assertion in
    // lockstep so style regressions trip a test, not just a dogfood eyeroll.
    expect(prompt).toContain("HARD BAN on these characters: tilde");
  });

  it("injects [CURRENT PHASE] tag", () => {
    const prompt = buildStrategistPrompt({
      context: minimalContext, mode: "plan",
      intent: "plan_action", phase: "warnings_review",
      gaps: { hard: [], soft: [], info: [], all: [] },
      userMessage: "ok",
    });
    expect(prompt).toContain("[CURRENT PHASE: warnings_review]");
    expect(prompt).toContain("[CURRENT INTENT: plan_action]");
  });

  it("locks down writes for educational intent", () => {
    const prompt = buildStrategistPrompt({
      context: minimalContext, mode: "converse",
      intent: "educational", phase: "gather",
      gaps: { hard: [], soft: [], info: [], all: [] },
      userMessage: "what's a lookalike?",
    });
    expect(prompt).toContain("READ-ONLY THIS TURN");
    expect(prompt).toContain("Read-only");
  });

  it("flags AOV/margin truncated cascade", () => {
    const prompt = buildStrategistPrompt({
      context: minimalContext, mode: "plan",
      intent: "plan_action", phase: "gather",
      gaps: { hard: [], soft: [], info: [], all: [] },
      userMessage: "campaign",
    });
    // Cascade label updated to reflect the per-product-only model (no longer
    // "TRUNCATED CASCADE" — that was the old cascade name when business AOV
    // was the last-resort fallback).
    expect(prompt).toContain("TRUNCATED PER-PRODUCT CASCADE");
    expect(prompt).toContain("NEVER fall back to industry priors");
  });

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
