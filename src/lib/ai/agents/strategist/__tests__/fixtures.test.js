/**
 * Strategist fixtures — deterministic behavioral assertions.
 *
 * Each fixture represents a user profile (cold-launch / full-dtc / regulated).
 * Tests run gapClassifier + derivePhase + selectArchetype + computeSoftWarnings
 * against the fixture's draft and verify the expected outcomes.
 *
 * No LLM calls — pure functions over fixture data. Fast, reproducible.
 */

import { describe, it, expect } from "vitest";
import path from "path";
import fs from "fs";
import { classifyGaps } from "../gapClassifier";
import { derivePhase } from "../phaseDerivation";
import { selectArchetype } from "@/playbooks/archetypes/selector";
import { computeSoftWarnings } from "../computeSoftWarnings";

const FIXTURES_DIR = path.join(__dirname, "fixtures");
function load(name) {
  return JSON.parse(fs.readFileSync(path.join(FIXTURES_DIR, `${name}.json`), "utf-8"));
}

describe("fixture: cold-launch-user", () => {
  const fx = load("cold-launch-user");

  it("classifies expected HARD blockers", () => {
    const gaps = classifyGaps(fx.draft);
    const hardFields = gaps.hard.map((g) => g.field).sort();
    for (const expected of fx.expectations.hard_gap_fields) {
      expect(hardFields, `expected HARD gap on '${expected}'`).toContain(expected);
    }
  });

  it("derives 'gather' phase (HARD blockers remain)", () => {
    expect(derivePhase(fx.draft)).toBe(fx.expectations.phase);
  });

  it("would select COLD_LAUNCH archetype when inputs are provided", () => {
    const out = selectArchetype(fx.selector_inputs);
    expect(out.archetype_name).toBe(fx.expectations.archetype_when_inputs_provided);
  });
});

describe("fixture: full-dtc-user", () => {
  const fx = load("full-dtc-user");

  it("has zero HARD blockers", () => {
    const gaps = classifyGaps(fx.draft);
    expect(gaps.hard).toEqual([]);
  });

  it("selectArchetype picks BROAD_PLUS_RETENTION for the cohort + budget", () => {
    const out = selectArchetype(fx.selector_inputs);
    expect(out.archetype_name).toBe(fx.expectations.archetype_expected);
    expect(out.reason_code).toBe("retention_justified");
  });

  it("derives 'plan_review' phase when warnings empty + decisions set", () => {
    expect(derivePhase(fx.draft)).toBe(fx.expectations.phase_when_warnings_empty);
  });

  it("computes soft warnings (>=0 entries; structure validates)", () => {
    const warnings = computeSoftWarnings({
      draft: fx.draft,
      contextSnapshot: fx.draft.context_snapshot,
      objective: "OUTCOME_SALES",
    });
    for (const w of warnings) {
      expect(w).toHaveProperty("severity");
      expect(w).toHaveProperty("source");
      expect(w).toHaveProperty("message");
      expect(w).toHaveProperty("computed_at");
    }
  });
});

describe("fixture: regulated-industry-user", () => {
  const fx = load("regulated-industry-user");

  it("includes sub_niche in HARD gaps because Legal Services has subNiche definition", () => {
    const gaps = classifyGaps(fx.draft);
    const hardFields = gaps.hard.map((g) => g.field);
    for (const expected of fx.expectations.hard_gap_fields_must_include) {
      expect(hardFields, `expected HARD gap on '${expected}'`).toContain(expected);
    }
  });

  it("derives 'gather' phase (sub_niche unfilled)", () => {
    expect(derivePhase(fx.draft)).toBe(fx.expectations.phase);
  });
});

describe("cross-fixture invariants", () => {
  it("AOV/margin HARD when product has neither (cold-launch fixture)", () => {
    const fx = load("cold-launch-user");
    const gaps = classifyGaps(fx.draft);
    const hardFields = gaps.hard.map((g) => g.field);
    expect(hardFields).toContain("aov_cents");
    expect(hardFields).toContain("margin_pct");
  });

  it("AOV/margin NOT HARD when product has aov_cents > 0 set", () => {
    // full-dtc fixture: product carries aov_cents=$58 (basket-aware, from
    // Shopify) + margin_pct=55. The gate is value-based — if aov_cents has
    // a real number on the product, gate closes regardless of provenance.
    const fx = load("full-dtc-user");
    const gaps = classifyGaps(fx.draft);
    const hardFields = gaps.hard.map((g) => g.field);
    expect(hardFields).not.toContain("aov_cents");
    expect(hardFields).not.toContain("margin_pct");
  });

  it("AOV gate fires when product has price but no AOV", () => {
    // Synthetic: product with price set, aov null. Gate fires every turn
    // until aov_cents > 0 lives on the product. The pricing card pre-fills
    // with price as the default, so the user can accept with one click.
    const draft = {
      user_inputs: { product_id_choice: "shop-prod-9", proposed_at: null },
      context_snapshot: {
        business: {
          products: [{
            id: "shop-prod-9", price_cents: 1000, aov_cents: null,
            aov_source: null, margin_pct: 50,
          }],
        },
      },
      blot_decisions: {},
    };
    const gaps = classifyGaps(draft);
    expect(gaps.hard.map((g) => g.field)).toContain("aov_cents");
  });

  it("AOV gate closes once aov_cents > 0 is set on the product (regardless of source)", () => {
    // No more 'user_skipped' acknowledgment branch — the gate now requires
    // an actual AOV value. Whether it came from Shopify auto-pop, manual
    // user entry, or a user accepting the price-as-AOV default doesn't
    // matter; what matters is aov_cents has a real number.
    const draft = {
      user_inputs: { product_id_choice: "shop-prod-9", proposed_at: null },
      context_snapshot: {
        business: {
          products: [{
            id: "shop-prod-9", price_cents: 1000, aov_cents: 1000,
            aov_source: "user_manual", margin_pct: 50,
          }],
        },
      },
      blot_decisions: {},
    };
    const gaps = classifyGaps(draft);
    expect(gaps.hard.map((g) => g.field)).not.toContain("aov_cents");
  });
});
