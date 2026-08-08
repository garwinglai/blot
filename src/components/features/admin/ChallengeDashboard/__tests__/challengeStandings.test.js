import { describe, it, expect } from "vitest";
import { summarize, sortRows, standingFor, REFUND_OWED, MADE_IT_BACK } from "../challengeStandings";

// Shape matches what computeChallengeProgress returns.
const row = ({ daysLeft = 30, met = 3, made = 0, target = 599 } = {}) => ({
  daysLeft,
  rules: [
    { key: "build", done: met > 0 },
    { key: "run", done: met > 1 },
    { key: "spend", done: met > 2 },
  ],
  rulesMet: met,
  result: { current: made, target, done: target > 0 && made >= target },
});

describe("standingFor", () => {
  it("calls a refund owed once the term ends with every rule met and results short", () => {
    expect(standingFor(row({ daysLeft: 0, met: 3, made: 100 })).label).toBe(REFUND_OWED);
  });

  it("owes nothing when a rule was missed", () => {
    expect(standingFor(row({ daysLeft: 0, met: 2, made: 100 })).label).toBe("Did not qualify");
  });

  it("does not owe a refund while the term is still running", () => {
    expect(standingFor(row({ daysLeft: 5, met: 3, made: 0 })).label).toBe("In progress");
  });

  // Earning it back settles the question early, and nothing later can unsettle it.
  it("reads as made it back even mid-term with rules unmet", () => {
    expect(standingFor(row({ daysLeft: 40, met: 0, made: 900 })).label).toBe(MADE_IT_BACK);
  });
});

describe("summarize", () => {
  it("counts owed money separately from open exposure", () => {
    const totals = summarize([
      row({ daysLeft: 0, met: 3, made: 0, target: 599 }), // owed
      row({ daysLeft: 20, met: 1, made: 0, target: 299 }), // still open
      row({ daysLeft: 0, met: 1, made: 0, target: 599 }), // missed a rule, owes nothing
      row({ daysLeft: 10, met: 3, made: 800, target: 599 }), // cleared
    ]);

    expect(totals).toMatchObject({ enrolled: 4, owed: 1, owedUsd: 599, exposureUsd: 299 });
  });

  it("is empty-safe", () => {
    expect(summarize([])).toMatchObject({ enrolled: 0, owed: 0, owedUsd: 0, exposureUsd: 0 });
  });
});

describe("sortRows", () => {
  it("puts refunds owed first and soonest-to-settle ahead within a group", () => {
    const owed = row({ daysLeft: 0, met: 3, made: 0 });
    const openSoon = row({ daysLeft: 3, met: 1 });
    const openLater = row({ daysLeft: 90, met: 1 });
    const cleared = row({ daysLeft: 10, met: 3, made: 900 });

    const sorted = sortRows([cleared, openLater, openSoon, owed]);
    expect(sorted.map((r) => standingFor(r).label)).toEqual([
      REFUND_OWED,
      "In progress",
      "In progress",
      MADE_IT_BACK,
    ]);
    expect(sorted[1].daysLeft).toBe(3);
  });
});
