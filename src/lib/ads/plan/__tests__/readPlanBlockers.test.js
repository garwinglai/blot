/**
 * The most actionable content on the plan page, and until now the only content with no
 * component. These lock the shape so it cannot quietly stop rendering again.
 */
import { describe, it, expect } from "vitest";
import { readPlanBlockers } from "../readPlanBlockers";

// The real shape, from a live plan.
const PLAN = {
  commitment: {
    fix_before_launch: [
      { problem: "Your homepage hides the price 7 screens down, so a cold visitor can't tell if it's a $10 or a $500 tool before leaving.", fix: "Add 'Free for 7 days, then $59/month' next to the Start for free button on the first screen." },
      { problem: "The page loads in 4.4s on a phone, slow enough to lose people you already paid for the click.", fix: "Get phone load under 2.5s — the measured drag is unused scripts loading on that page." },
    ],
    still_open: [
      { missing: "How long a subscriber stays", changes: "A subscriber keeps paying, so knowing they stay 4-5 months tells us a signup can cost far more than the $44 break-even on one payment." },
    ],
  },
};

describe("readPlanBlockers", () => {
  it("reads both lists off the commitment", () => {
    const r = readPlanBlockers(PLAN);
    expect(r.blockers).toHaveLength(2);
    expect(r.blockers[0].problem).toMatch(/hides the price 7 screens down/);
    expect(r.blockers[0].fix).toMatch(/Free for 7 days/);
    expect(r.openQuestions).toHaveLength(1);
    expect(r.openQuestions[0].missing).toBe("How long a subscriber stays");
  });

  it("keeps the two apart, because they are different asks", () => {
    // A blocker is broken and costs money the moment it runs. An open question is something
    // only the owner knows, which would change the plan rather than repair it.
    const r = readPlanBlockers(PLAN);
    expect(r.blockers.some((b) => b.problem.includes("subscriber"))).toBe(false);
  });

  it("drops a half-written item rather than rendering a dangling row", () => {
    // A problem with no fix is a complaint; a fix with no problem is an instruction nobody can
    // weigh. Either one alone makes the list look broken.
    const partial = { commitment: { fix_before_launch: [
      { problem: "Something is wrong" },
      { fix: "Do this" },
      { problem: "  ", fix: "Do that" },
      { problem: "Real problem", fix: "Real fix" },
    ] } };
    expect(readPlanBlockers(partial).blockers).toEqual([{ problem: "Real problem", fix: "Real fix" }]);
  });

  it("shows blockers on a plan that never committed a goal cost", () => {
    /**
     * ⚠️ THE COUPLING THIS EXISTS TO AVOID. `readCommitment` returns null without a positive
     * goal cost per result, so reading blockers through it would hide a broken landing page on
     * exactly the plans least able to afford one.
     */
    const noGoal = { commitment: { fix_before_launch: [{ problem: "Ads have no link", fix: "Add your signup URL" }] } };
    expect(readPlanBlockers(noGoal).blockers).toHaveLength(1);
  });

  it("renders nothing when a plan has neither, which is the good case", () => {
    expect(readPlanBlockers({ commitment: { fix_before_launch: [], still_open: [] } })).toBeNull();
    expect(readPlanBlockers({})).toBeNull();
    expect(readPlanBlockers(null)).toBeNull();
  });
});
