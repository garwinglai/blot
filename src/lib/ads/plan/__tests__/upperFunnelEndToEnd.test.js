import { describe, it, expect } from "vitest";
import { legalOptionsFor } from "@/lib/ads/guardrails/legalOptions";
import { isLegalChoice } from "@/lib/ads/guardrails/legalOptions";
import { OPTIMIZATION_EVENTS } from "@/lib/ai/agents/strategist/llmPlanGenerator/schema";
import { buildUpperFunnelPlan } from "../buildUpperFunnelPlan";
import { optimizationEventOptions, resolveAdSetOptimization } from "../resolveOptimization";

/**
 * The expanded upper-funnel goals have to survive FOUR gates before they reach
 * Meta, and each one used to hold its own copy of the list:
 *
 *   1. OPTIMIZATION_EVENTS  — the zod enum the strategist's answer is parsed against
 *   2. legalOptionsFor()    — the menu the LLM is actually shown
 *   3. isLegalChoice()      — the post-choice validator
 *   4. buildUpperFunnelPlan — which SILENTLY clamps an unknown event to the
 *                             objective's default, so a missing entry produced a
 *                             plausible wrong plan instead of an error
 *
 * A value absent from any one of them is a value Blot cannot choose, with no
 * failure to trace. These walk each option through all four and then through the
 * resolver push calls, so "the editor offers it" and "Blot can plan and ship it"
 * cannot come apart.
 */
const UPPER = [
  { objective: "OUTCOME_TRAFFIC", key: "TRAFFIC" },
  { objective: "OUTCOME_AWARENESS", key: "AWARENESS" },
  { objective: "OUTCOME_ENGAGEMENT", key: "ENGAGEMENT" },
];

const INPUT = {
  brand_name: "Acme",
  product_focus: { product_id: "p1", name: "Acme", price_cents: 5000, margin_percent: 50 },
  geo: { countries: ["US"] },
  budget: { period: "daily", daily_budget_cents: 5000 },
  schedule: { start_date: "2026-08-20", end_date: null, duration_days: 14 },
  pixel_id: "px1",
  page_id: "pg1",
  cohort: null,
};

describe("every upper-funnel option survives all four gates", () => {
  for (const { objective, key } of UPPER) {
    for (const event of optimizationEventOptions(key)) {
      it(`${objective} / ${event}`, () => {
        // 1 — the strategist's answer parses
        expect(() => OPTIMIZATION_EVENTS.parse(event)).not.toThrow();

        // 2 — it is on the menu the LLM is shown
        expect(legalOptionsFor().events_by_objective[objective]).toContain(event);

        // 3 — the validator accepts the pair
        expect(isLegalChoice(objective, event).legal).toBe(true);

        // 4 — the builder KEEPS it rather than clamping to the default.
        //     This is the gate that failed silently.
        const plan = buildUpperFunnelPlan(objective, { ...INPUT, optimization_event: event });
        expect(plan.ad_sets[0].optimization_event).toBe(event);

        // The audit trail is how a clamp announces itself. "strategist_choice"
        // means the builder kept what was asked for; "default_event" is the
        // silent substitution this test exists to catch.
        const audit = plan.audit.entries.find((a) => a.key === "optimization_event");
        expect(audit.reason_code).toBe("strategist_choice");
      });
    }
  }
});

describe("and reaches push as a real Meta optimization_goal", () => {
  for (const { objective, key } of UPPER) {
    for (const event of optimizationEventOptions(key)) {
      it(`${objective} / ${event} resolves a goal and promotes nothing`, () => {
        const planData = { objective, optimization_event: event };
        const r = resolveAdSetOptimization(planData, {}, { pixelId: "px1", pageId: "pg1" });

        // A real goal, not the objective's fallback standing in for a gap.
        expect(r.optimizationGoal).toBeTruthy();
        expect(r.billingEvent).toBe("IMPRESSIONS");

        // ⚠️ Upper-funnel ad sets promote NOTHING. Meta rejects a promoted_object
        // on a delivery-goal ad set, and sending one is how an expanded list
        // would break a push that used to work.
        expect(r.promotedObject).toBe(null);
        expect(r.leadFormId).toBe(null);
      });
    }
  }

  it("gives each option its own goal, so none is silently the default", () => {
    for (const { objective, key } of UPPER) {
      const goals = optimizationEventOptions(key).map(
        (event) => resolveAdSetOptimization({ objective, optimization_event: event }, {}, {}).optimizationGoal,
      );
      expect(new Set(goals).size).toBe(goals.length);
    }
  });
});
