import { describe, it, expect } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import GoalApprovalCard from "../GoalApprovalCard";

const pendingAction = {
  action: "set_goal",
  payload: {
    plan_id: "pl1", conversation_id: "c1", product_id: "p1",
    was_cents: 5000, goal_cents: 6000, expected_cents: 7000, why: "You asked to aim for $60 a lead.",
    results_was: 30, results_now: 25, window_days: 30, result_noun: "lead",
  },
};
const render = (props = {}) => renderToStaticMarkup(createElement(GoalApprovalCard, { pendingAction, messageId: "m1", ...props }));
const text = (html) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

/** The one surface a campaign's goal moves through, so the change is never silent. */
describe("GoalApprovalCard", () => {
  it("shows the old and new goal, what the window buys at each, and why, before anything changes", () => {
    const t = text(render());
    expect(t).toContain("Change the goal");
    expect(t).toMatch(/Goal per lead \$50 → \$60/);
    expect(t).toMatch(/Leads at the goal over 30 days about 30 → about 25/);
    expect(t).toContain("Expected cost stays $70, what the market charges.");
    expect(t).toContain("You asked to aim for $60 a lead.");
    expect(t).toContain("Set this goal");
    expect(t).toContain("Keep $50");
  });

  it("says where it landed once approved or kept, with no buttons", () => {
    expect(text(render({ appliedStatus: "applied" }))).toContain("Goal set");
    const kept = text(render({ appliedStatus: "kept_as_is" }));
    expect(kept).toContain("Kept the goal");
    expect(kept).not.toContain("Set this goal");
  });
});
