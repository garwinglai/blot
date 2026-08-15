import { describe, it, expect } from "vitest";
import {
  summarize,
  sortRows,
  standingFor,
  REFUND_OWED,
  MADE_IT_BACK,
  NOT_STARTED,
} from "../challengeStandings";

// Shape matches what computeChallengeProgress returns.
const row = ({ daysLeft = 30, met = 3, made = 0, target = 599 } = {}) => ({
  daysLeft,
  pending: false,
  rules: [
    { key: "build", done: met > 0 },
    { key: "run", done: met > 1 },
    { key: "spend", done: met > 2 },
  ],
  rulesMet: met,
  result: { current: made, target, done: target > 0 && made >= target },
});

// Paid and qualified, no campaign live yet: no term, no rules, no result.
const pendingRow = () => ({
  pending: true,
  daysLeft: 0,
  launchBy: "2026-10-01T00:00:00.000Z",
  rules: [],
  rulesMet: 0,
  result: null,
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

  // REFUND_OWED needs daysLeft 0, and computeChallengeProgress used to return
  // NOT_ENROLLED for any closed term — so no row with daysLeft 0 ever reached
  // this function and the whole branch was dead. Ended rows now flow through.
  it("reaches refund owed at all, now that closed terms still report", () => {
    const closed = { ...row({ daysLeft: 0, met: 3, made: 0, target: 599 }), ended: true };
    expect(standingFor(closed).label).toBe(REFUND_OWED);
    expect(summarize([closed])).toMatchObject({ owed: 1, owedUsd: 599 });
  });

  // Earning it back settles the question early, and nothing later can unsettle it.
  it("reads as made it back even mid-term with rules unmet", () => {
    expect(standingFor(row({ daysLeft: 40, met: 0, made: 900 })).label).toBe(MADE_IT_BACK);
  });

  // A pending row has daysLeft 0 and no rules met, which every later test reads
  // as a term that ran and failed. Checking it first is what stops the dashboard
  // saying "did not qualify" about someone who paid yesterday.
  it("reads a subscriber who has not launched as not started, never as a failure", () => {
    expect(standingFor(pendingRow()).label).toBe(NOT_STARTED);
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

  it("counts not-started rows apart, and adds nothing to exposure for them", () => {
    // They have no term and no result. Folding them into exposure would invent a
    // liability that doesn't exist until they launch.
    const totals = summarize([row({ daysLeft: 20, met: 1, target: 299 }), pendingRow()]);
    expect(totals).toMatchObject({ enrolled: 1, notStarted: 1, exposureUsd: 299 });
  });

  it("is empty-safe", () => {
    expect(summarize([])).toMatchObject({
      enrolled: 0,
      notStarted: 0,
      owed: 0,
      owedUsd: 0,
      exposureUsd: 0,
    });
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
