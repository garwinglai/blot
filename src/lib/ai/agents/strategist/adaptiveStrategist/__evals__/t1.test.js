/**
 * T1 eval harness — the gate that informs flipping ADAPTIVE_STRATEGIST_ENABLED
 * (BLOT-GENERIC-STRATEGIST-PLAN.md §0 Lane B, §11).
 *
 * The smoke test (choiceSmoke.test.js) PRINTS what the model picks for eyeballing.
 * This harness GRADES it: for every judge-gated business fixture it runs the real
 * strategist end-to-end, then runs an independent LLM-judge (judgeChoice.js) that
 * scores the choice on specificity ("is this unmistakably about THIS business, not
 * a template?") and grounding ("does every claim trace to the brief, or stay
 * honestly hedged?"). A fixture passes only when verdictPasses(verdict) holds.
 *
 * Why this is the make-or-break gate: the whole risk of inverting a deterministic
 * engine into an LLM-strategist is bland slop. Numeric provenance is already
 * guaranteed by construction (the choice schema has zero numeric fields — A3 — and
 * every number is routed through the deterministic builders), so the only thing
 * left to prove with a live model is that the QUALITATIVE strategy is specific and
 * grounded. That's exactly what this scores.
 *
 * Opt-in (no key burn on `npm test`):
 *   EVAL_LIVE=1 npx vitest run src/lib/ai/agents/strategist/adaptiveStrategist/__evals__/t1.test.js
 *
 * Reading the output: each fixture prints its scores + the judge's reasons + any
 * ungrounded claims. A failing run tells you WHICH dimension fell short and WHY,
 * so you can tune the strategist prompt (not just "it failed").
 *
 * The non-live structural check (always runs) guards the harness itself:
 * verdictPasses thresholds + fixture coverage, so the gate can't silently rot.
 */

import dotenv from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it, expect } from "vitest";
import { runAdaptiveStrategist } from "../runAdaptiveStrategist";
import { buildAdaptiveStrategistInput } from "../buildAdaptiveStrategistInput";
import { isLegalChoice } from "@/lib/ads/guardrails/legalOptions";
import { judgeChoice, verdictPasses } from "../judgeChoice";
import { FIXTURES } from "./fixtures";

// vitest does not auto-load Next.js env files; the keys live in .env.local.
// __evals__ → adaptiveStrategist → strategist → agents → ai → lib → src → root (7 up).
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, "../../../../../../../.env.local") });

const live = process.env.EVAL_LIVE === "1";
const TIMEOUT_MS = 120_000;

// ── Structural checks (always run — guard the gate itself) ───────────────────
describe("T1 harness — structural integrity (no LLM)", () => {
  it("corpus covers ≥4 business models spanning SALES + LEADS", () => {
    expect(FIXTURES.length).toBeGreaterThanOrEqual(4);
    const judged = FIXTURES.filter((f) => f.expected?.judge);
    expect(judged.length).toBeGreaterThanOrEqual(3);
    const objectives = new Set(judged.map((f) => f.expected.objective));
    expect(objectives.has("OUTCOME_SALES")).toBe(true);
    expect(objectives.has("OUTCOME_LEADS")).toBe(true);
  });

  it("verdictPasses gates on specificity, grounding, slop, objective_fit, ungrounded claims", () => {
    const strong = {
      specificity_score: 9,
      grounding_score: 9,
      is_generic_slop: false,
      objective_fit: true,
      ungrounded_claims: [],
    };
    expect(verdictPasses(strong)).toBe(true);

    expect(verdictPasses({ ...strong, specificity_score: 6 })).toBe(false); // template-y
    expect(verdictPasses({ ...strong, grounding_score: 6 })).toBe(false); // unsupported claims
    expect(verdictPasses({ ...strong, is_generic_slop: true })).toBe(false); // slop
    expect(verdictPasses({ ...strong, objective_fit: false })).toBe(false); // wrong objective
    expect(verdictPasses({ ...strong, ungrounded_claims: ["invented 3x ROAS"] })).toBe(false);
    expect(verdictPasses(null)).toBe(false); // judge failure ≠ pass
  });
});

// ── Live judged run (EVAL_LIVE=1) ────────────────────────────────────────────
(live ? describe : describe.skip)("T1 harness — judged strategist runs (live)", () => {
  for (const fx of FIXTURES.filter((f) => f.expected?.judge)) {
    it(
      `${fx.name} produces a specific, grounded, correctly-objected choice`,
      async () => {
        const { builderInput, economics } = buildAdaptiveStrategistInput({
          workingDraft: fx.workingDraft,
          contextSnapshot: fx.contextSnapshot,
        });
        // Mirror the live articulation path: the user's explicit ask is sourced
        // from user_inputs and fed to the strategist (and the judge).
        const ui = fx.workingDraft?.user_inputs || {};
        const statedIntent =
          ui.objective_preference || ui.campaign_goal
            ? { objective: ui.objective_preference || null, goal: ui.campaign_goal || null }
            : null;
        const result = await runAdaptiveStrategist({
          builderInput,
          contextSnapshot: fx.contextSnapshot,
          economics,
          statedIntent,
        });

        expect(result.choice).toBeTruthy();
        const choice = result.choice;

        // Objective + legality (deterministic, cheap, catches the worst failure first).
        expect(isLegalChoice(choice.objective, choice.conversion_event).legal).toBe(true);
        if (fx.expected.objective) {
          expect(choice.objective).toBe(fx.expected.objective);
        }
        // Honor-but-advise: a fixture with an explicit ask that conflicts with
        // the business's natural objective should carry an advisory.
        if (fx.expected.expect_advisory) {
          expect(choice.objective_advisory).toBeTruthy();
        }

        // The judge — specificity + grounding (sees the explicit ask too).
        const verdict = await judgeChoice({ contextSnapshot: fx.contextSnapshot, choice, statedIntent });
        expect(verdict).toBeTruthy();

        // eslint-disable-next-line no-console
        console.log(
          `\n──────── ${fx.name} ────────\n` +
            `objective: ${choice.objective} → ${choice.conversion_event}  (build ok: ${result.ok})\n` +
            `specificity: ${verdict.specificity_score}/10 — ${verdict.specificity_reason}\n` +
            `grounding:   ${verdict.grounding_score}/10 — ${verdict.grounding_reason}\n` +
            `slop: ${verdict.is_generic_slop}  objective_fit: ${verdict.objective_fit}\n` +
            `ungrounded: ${JSON.stringify(verdict.ungrounded_claims)}\n` +
            (choice.objective_advisory ? `advisory: ${choice.objective_advisory}\n` : "") +
            `PASS: ${verdictPasses(verdict)}`,
        );

        expect(verdictPasses(verdict)).toBe(true);
      },
      TIMEOUT_MS,
    );
  }
});
