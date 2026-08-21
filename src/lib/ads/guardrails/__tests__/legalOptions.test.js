import { describe, it, expect } from "vitest";
import { legalOptionsFor, isLegalChoice } from "../legalOptions";

describe("legalOptionsFor", () => {
  it("returns the buildable objectives (Sales, Leads, Traffic, Engagement, Awareness; not App)", () => {
    const { objectives, events_by_objective } = legalOptionsFor();
    expect(objectives).toContain("OUTCOME_SALES");
    expect(objectives).toContain("OUTCOME_LEADS");
    expect(objectives).toContain("OUTCOME_TRAFFIC");
    expect(objectives).toContain("OUTCOME_ENGAGEMENT");
    expect(objectives).toContain("OUTCOME_AWARENESS");
    expect(objectives).not.toContain("OUTCOME_APP_PROMOTION"); // blocked by supportedObjectives
    expect(events_by_objective.OUTCOME_SALES).toContain("PURCHASE");
    // Signup-led businesses need a terminal event that isn't a form fill.
    /**
     * ⚠️ ASSERTS THE SET, NOT THE ORDER. The menu now derives from
     * resolveOptimization, whose lists run closest-to-revenue first
     * (SUBSCRIBE, COMPLETE_REGISTRATION, LEAD) — the same order the human sees
     * in the ad-set editor. Pinning a different order here would mean the two
     * menus disagree again, which is the drift this derivation removed. What
     * must hold is that all three signup-led events stay legal.
     */
    expect([...events_by_objective.OUTCOME_LEADS].sort()).toEqual(
      ["COMPLETE_REGISTRATION", "LEAD", "SUBSCRIBE"],
    );
    expect(events_by_objective.OUTCOME_TRAFFIC).toContain("LINK_CLICK");
    expect(events_by_objective.OUTCOME_ENGAGEMENT).toContain("POST_ENGAGEMENT");
    expect(events_by_objective.OUTCOME_AWARENESS).toContain("REACH");
  });

  it("returns a defensive copy (callers can't mutate the source)", () => {
    const a = legalOptionsFor();
    a.events_by_objective.OUTCOME_SALES.push("HACKED");
    expect(legalOptionsFor().events_by_objective.OUTCOME_SALES).not.toContain("HACKED");
  });
});

describe("isLegalChoice", () => {
  it("accepts a legal objective+event pair", () => {
    expect(isLegalChoice("OUTCOME_SALES", "PURCHASE").legal).toBe(true);
    expect(isLegalChoice("OUTCOME_SALES", "ADD_TO_CART").legal).toBe(true);
    expect(isLegalChoice("OUTCOME_LEADS", "LEAD").legal).toBe(true);
    expect(isLegalChoice("OUTCOME_LEADS", "COMPLETE_REGISTRATION").legal).toBe(true);
    expect(isLegalChoice("OUTCOME_LEADS", "SUBSCRIBE").legal).toBe(true);
    expect(isLegalChoice("OUTCOME_TRAFFIC", "LINK_CLICK").legal).toBe(true);
  });

  it("keeps signup events off the Sales objective", () => {
    // Meta rejects the pair, and allowing it would let a Sales campaign
    // optimize on an event that carries no revenue.
    expect(isLegalChoice("OUTCOME_SALES", "COMPLETE_REGISTRATION").legal).toBe(false);
    expect(isLegalChoice("OUTCOME_SALES", "SUBSCRIBE").legal).toBe(false);
  });

  it("rejects an event illegal for the objective", () => {
    const r = isLegalChoice("OUTCOME_LEADS", "PURCHASE");
    expect(r.legal).toBe(false);
    expect(r.reason).toMatch(/not valid/i);
  });

  it("rejects an unsupported objective", () => {
    expect(isLegalChoice("OUTCOME_APP_PROMOTION", "APP_INSTALL").legal).toBe(false);
  });

  it("rejects an unknown / unmapped objective (defense past the schema enums)", () => {
    expect(isLegalChoice("OUTCOME_MADE_UP", "PURCHASE").legal).toBe(false);
    // A legal objective paired with an event that isn't valid for it is rejected.
    expect(isLegalChoice("OUTCOME_AWARENESS", "PURCHASE").legal).toBe(false);
  });
});
