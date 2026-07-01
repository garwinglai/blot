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
import { FIXTURES } from "./fixtures";

// vitest does not auto-load Next.js env files; the keys live in .env.local.
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
// __evals__ → adaptiveStrategist → strategist → agents → ai → lib → src → root (7 up).
dotenv.config({ path: path.resolve(__dirname, "../../../../../../../.env.local") });

const live = process.env.EVAL_LIVE === "1";
const TIMEOUT_MS = 90_000;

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
