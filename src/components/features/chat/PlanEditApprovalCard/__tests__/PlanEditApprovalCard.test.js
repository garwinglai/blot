import { describe, it, expect } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import PlanEditApprovalCard from "../PlanEditApprovalCard";

/**
 * The plan-edit card as the owner reads it. Live 2026-09-28: $50 → $500/day was approved
 * with a checked "optimize for sign-ups" riding along, and the finished card listed only the
 * budget, so the owner never learned the optimization had changed.
 */
const pendingAction = {
  action: "update_plan",
  payload: {
    summary: "Increase daily budget from $50 to $500",
    changes: [{ field: "budget_cents", new_value: 50000 }],
    plan_snapshot: { budget_cents: 5000, budget_period: "daily", optimization_event: "LEAD" },
    evaluation: { verdict: "good", reasoning: "About 50 leads a week, enough for Meta to finish learning." },
    rethink: { suggestions: [{ field: "optimization_event", from: "LEAD", to: "COMPLETE_REGISTRATION", reason: "A sign-up is the real conversion.", apply: { field: "optimization_event", new_value: "COMPLETE_REGISTRATION" } }] },
  },
};
const text = (html) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;|&apos;/g, "'").replace(/\s+/g, " ");

describe("the plan-edit card", () => {
  it("titles itself with the change and shows each one as from → to, per day", () => {
    const out = text(renderToStaticMarkup(createElement(PlanEditApprovalCard, { pendingAction })));
    expect(out).toContain("Increase daily budget from $50 to $500");
    expect(out).toContain("Budget $50/day → $500/day");
    expect(out).not.toContain("Plan update");
  });

  it("shows Blot's recommendation as a row the owner can see and drop", () => {
    const out = text(renderToStaticMarkup(createElement(PlanEditApprovalCard, { pendingAction })));
    expect(out).toContain("Optimize for Recommended Leads → Sign-ups");
    expect(out).toContain("A sign-up is the real conversion.");
  });

  it("lists everything that was applied, recommendations included", () => {
    const appliedChanges = [{ field: "budget_cents", new_value: 50000 }, { field: "optimization_event", new_value: "COMPLETE_REGISTRATION" }];
    const out = text(renderToStaticMarkup(createElement(PlanEditApprovalCard, { pendingAction, appliedStatus: "applied", appliedChanges })));
    expect(out).toContain("Budget $50/day → $500/day");
    expect(out).toContain("Optimize for Leads → Sign-ups");
    expect(out).toContain("Applied");
  });
});
