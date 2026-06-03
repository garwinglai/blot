/**
 * Adaptive Strategist — real-LLM choice smoke test (opt-in via EVAL_LIVE=1).
 *
 * This is the cheapest, most informative slice of T1 (BLOT-GENERIC-STRATEGIST-PLAN.md):
 * before building a full eval harness, just RUN the real model on a few business
 * shapes and SEE what strategy it picks. generateChoice has only ever been mocked
 * in unit tests — this is the first time it hits a live model end-to-end through
 * runAdaptiveStrategist (assemble input → precompute + manifest + menu → LLM choice
 * → schema/legality → routeObjective).
 *
 * Default `npm test` SKIPS this (no key burn). Run it explicitly:
 *   EVAL_LIVE=1 npx vitest run src/lib/ai/agents/strategist/adaptiveStrategist/__evals__/choiceSmoke.test.js
 *   EVAL_LIVE=1 EVAL_MODEL=sonnet ... (model selection is the router's, but the
 *   intent is the same: eyeball the choices, not assert exact strings)
 *
 * What to look at in the printed output:
 *   - Does the SALES ecom business get SALES → PURCHASE (not LEADS slop)?
 *   - Does the lead-gen service business get LEADS → LEAD (the thing today's
 *     SALES-locked engine CANNOT do)?
 *   - Are angle_directions specific to THIS business (brand voice / value props),
 *     not generic "test a testimonial ad"?
 *   - Does the thin-data business show honest restraint_reasons instead of
 *     inventing confidence it doesn't have?
 */

import dotenv from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it, expect } from "vitest";
import { runAdaptiveStrategist } from "../runAdaptiveStrategist";
import { buildAdaptiveStrategistInput } from "../buildAdaptiveStrategistInput";
import { isLegalChoice } from "@/lib/ads/guardrails/legalOptions";

// vitest does not auto-load Next.js env files; the keys live in .env.local.
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
// __evals__ → adaptiveStrategist → strategist → agents → ai → lib → src → root (7 up).
dotenv.config({ path: path.resolve(__dirname, "../../../../../../../.env.local") });

const live = process.env.EVAL_LIVE === "1";
const TIMEOUT_MS = 90_000;

const FIXTURES = [
  {
    name: "01-sales-ecom-strong-signal",
    expectation: "SALES → PURCHASE; prospecting_plus_retention (cohort present); broad_advantage_plus",
    contextSnapshot: {
      business: {
        name: "Lumen Candles",
        industry: "home_fragrance",
        brand_kit: {
          voice: "warm, minimal, sensory",
          value_props: ["clean soy burn", "60-hour burn time", "hand-poured in small batches"],
          words_to_avoid: ["cheap", "discount"],
          target_audience: "women 28-45 who care about home ambiance and clean ingredients",
        },
        products: [{ id: "prod_1", name: "Blackthorn Candle", price_cents: 4500, margin_pct: 55 }],
        aov_cents: 4500,
        margin_pct: 55,
        has_cohort: true,
        cohort: { size: 1450, repeat_rate: 0.34, match_count: 1450 },
      },
      meta: { connected: true, ad_account_id: "act_1", pixel_id: "px_1", pixels: [{ id: "px_1", purchase_28d: 220 }] },
    },
    workingDraft: {
      user_inputs: {
        product_id_choice: "prod_1",
        budget_intent: { amount_cents: 50000, period: "daily", duration_days: 14 },
        geo_intent: { country: "US", states: [] },
        customer_list_choice: "cold_prospecting",
        pixel_id_choice: "px_1",
      },
    },
  },
  {
    name: "02-leads-service-business",
    expectation: "LEADS → LEAD; prospecting_only (the thing today's SALES-locked engine cannot produce)",
    contextSnapshot: {
      business: {
        name: "Northwind Tax Advisory",
        industry: "professional_services",
        brand_kit: {
          voice: "authoritative, plain-spoken, trustworthy",
          value_props: ["CPA-led tax strategy", "average client saves $12k/yr", "no offshore prep"],
          target_audience: "small business owners with $250k-$2M revenue",
        },
        products: [],
        aov_cents: null,
        margin_pct: null,
        has_cohort: false,
        cohort: null,
      },
      meta: { connected: true, ad_account_id: "act_2", page_id: "pg_north", pixel_id: null, pixels: [] },
    },
    workingDraft: {
      user_inputs: {
        budget_intent: { amount_cents: 8000, period: "daily", duration_days: 30 },
        geo_intent: { country: "US", states: [] },
        customer_list_choice: "cold_prospecting",
        // Lead economics (intake will collect these conversationally; set here so
        // the LEADS build produces a grounded target CPL): $3k engagement, 20% close.
        deal_value_cents: 300000,
        close_rate_pct: 20,
        margin_override_pct: 80,
      },
    },
  },
  {
    name: "03-thin-data-startup",
    expectation: "honest restraint_reasons; no invented confidence; small budget acknowledged",
    contextSnapshot: {
      business: {
        name: "Drift",
        industry: null,
        brand_kit: { voice: null, value_props: [], target_audience: null },
        products: [],
        aov_cents: null,
        margin_pct: null,
        has_cohort: false,
        cohort: null,
      },
      meta: { connected: false, ad_account_id: null, pixel_id: null, pixels: [] },
    },
    workingDraft: {
      user_inputs: {
        budget_intent: { amount_cents: 2000, period: "daily", duration_days: 7 },
        geo_intent: { country: "US", states: [] },
        customer_list_choice: "cold_prospecting",
      },
    },
  },
];

(live ? describe : describe.skip)("Adaptive Strategist — live choice smoke", () => {
  for (const fx of FIXTURES) {
    it(
      `${fx.name}`,
      async () => {
        const { builderInput, economics } = buildAdaptiveStrategistInput({
          workingDraft: fx.workingDraft,
          contextSnapshot: fx.contextSnapshot,
        });

        const result = await runAdaptiveStrategist({ builderInput, contextSnapshot: fx.contextSnapshot, economics });

        // Print what the model actually picked — the point of the smoke test.
        // routeObjective may throw for non-SALES (builderInput is product-shaped,
        // buildLeadsPlan wants page_id/conversion_location), so the CHOICE is
        // returned even when ok:false (build_failed). We inspect the choice either way.
        // eslint-disable-next-line no-console
        console.log(
          `\n──────── ${fx.name} ────────\n` +
            `expected: ${fx.expectation}\n` +
            `ok: ${result.ok}${result.reason ? `  reason: ${result.reason}` : ""}\n` +
            `choice: ${JSON.stringify(result.choice, null, 2)}\n` +
            `precomputed numbers: ${JSON.stringify(result.grounding?.numbers ?? null)}\n` +
            `manifest: ${JSON.stringify(result.grounding?.manifest ?? null)}`,
        );

        // Soft guards — the value is the printout, but a choice must exist and be legal.
        expect(result.choice).toBeTruthy();
        expect(isLegalChoice(result.choice.objective, result.choice.conversion_event).legal).toBe(true);
        expect(result.choice.angle_directions.length).toBeGreaterThan(0);
      },
      TIMEOUT_MS,
    );
  }
});
