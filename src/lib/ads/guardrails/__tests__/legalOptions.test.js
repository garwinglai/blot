import { describe, it, expect } from "vitest";
import { legalOptionsFor, isLegalChoice } from "../legalOptions";

describe("legalOptionsFor", () => {
  it("returns only buildable, supported objectives (SALES + LEADS today; not APP)", () => {
    const { objectives, events_by_objective } = legalOptionsFor();
    expect(objectives).toContain("OUTCOME_SALES");
    expect(objectives).toContain("OUTCOME_LEADS");
    expect(objectives).not.toContain("OUTCOME_APP_PROMOTION"); // blocked by supportedObjectives
    expect(events_by_objective.OUTCOME_SALES).toContain("PURCHASE");
    expect(events_by_objective.OUTCOME_LEADS).toEqual(["LEAD"]);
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
  });

  it("rejects an event illegal for the objective", () => {
    const r = isLegalChoice("OUTCOME_LEADS", "PURCHASE");
    expect(r.legal).toBe(false);
    expect(r.reason).toMatch(/not valid/i);
  });

  it("rejects an unsupported objective", () => {
    expect(isLegalChoice("OUTCOME_APP_PROMOTION", "APP_INSTALL").legal).toBe(false);
  });

  it("rejects an objective with no builder yet", () => {
    expect(isLegalChoice("OUTCOME_TRAFFIC", "LINK_CLICK").legal).toBe(false);
  });
});
