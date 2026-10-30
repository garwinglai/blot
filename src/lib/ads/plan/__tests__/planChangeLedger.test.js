import { describe, it, expect } from "vitest";
import { planChangeLedger } from "../planChangeLedger";

/**
 * `since_launch` says the budget went from $50 to $25. It cannot say who did it, and the two
 * readings are opposite: "you cut this on the 12th, so the 24 leads I planned for is about 12 now"
 * is a strategist keeping up with its owner, while "your budget drifted" about a change the owner
 * made in Blot — or one Blot itself recommended — reads as Blot not knowing its own account.
 *
 * The audit log already carries the actor, so this is a summarise. These pin the two rules that
 * make it safe: nothing is double-reported, and an unknown actor is never assumed to be Blot.
 */
const DAY = 86400000;
const NOW = Date.parse("2026-09-21T00:00:00.000Z");
const at = (daysAgo) => new Date(NOW - daysAgo * DAY).toISOString();

describe("planChangeLedger", () => {
  it("names who changed what, newest first, in plain words", () => {
    const log = [
      { timestamp: at(9), action: "plan_updated", by: "user", reason: "Changed: daily_budget_cents" },
      { timestamp: at(2), action: "budget_changed_externally", by: "meta", reason: "Daily budget changed outside Blot from $50.00 to $25.00. Plan updated to match what's running." },
    ];
    const out = planChangeLedger(log, { now: NOW });
    expect(out).toHaveLength(2);
    expect(out[0]).toMatchObject({ days_ago: 2, by: "meta", who: "someone in Ads Manager, outside Blot" });
    expect(out[0].what).toContain("$50.00 to $25.00");
    expect(out[1]).toMatchObject({ days_ago: 9, by: "user", who: "the owner, in Blot" });
    expect(out[1].what).toBe("Changed: daily_budget_cents");
  });

  it("skips what a better-shaped block already reports", () => {
    // Reporting either of these twice would have the read narrate one event as two: drift rides on
    // `changed_outside_blot` WITH from/to labels, and an executed move rides on `actions_taken`
    // WITH its measured outcome, which is strictly more useful than a log line.
    const log = [
      { timestamp: at(1), action: "drift_detected", by: "meta", field: "bid_strategy", reason: "Bid strategy changed" },
      { timestamp: at(1), action: "reduce", by: "blot", reason: "Reduced budget 20%" },
      { timestamp: at(1), action: "living_state_updated", by: "blot" },
      { timestamp: at(1), action: "plan_updated", by: "user", reason: "Changed: objective" },
    ];
    expect(planChangeLedger(log, { now: NOW }).map((e) => e.action)).toEqual(["plan_updated"]);
  });

  it("includes an unfamiliar action by default rather than dropping it", () => {
    // The right failure direction for a ledger: a new audit action surfaces without anyone
    // remembering to allow-list it. Silence is the expensive outcome here.
    const out = planChangeLedger([{ timestamp: at(1), action: "offer_swapped", by: "user", reason: "Free shipping turned on" }], { now: NOW });
    expect(out).toHaveLength(1);
    expect(out[0].what).toBe("Free shipping turned on");
  });

  it("never attributes an unknown actor to Blot", () => {
    // Blot claiming a change it did not make is the one attribution error that costs trust
    // outright, so an absent or unrecognised `by` says so.
    const out = planChangeLedger([
      { timestamp: at(1), action: "plan_updated", reason: "something" },
      { timestamp: at(1), action: "plan_updated", by: "cron", reason: "something else" },
    ], { now: NOW });
    expect(out.map((e) => e.who)).toEqual(["not recorded", "not recorded"]);
  });

  it("bounds the window and the count, and survives a junk log", () => {
    const old = { timestamp: at(90), action: "plan_updated", by: "user", reason: "ancient" };
    expect(planChangeLedger([old], { now: NOW })).toEqual([]);
    const many = Array.from({ length: 30 }, (_, i) => ({ timestamp: at(i), action: "plan_updated", by: "user", reason: `n${i}` }));
    expect(planChangeLedger(many, { now: NOW })).toHaveLength(10);
    expect(planChangeLedger(null)).toEqual([]);
    expect(planChangeLedger([null, {}, { action: "plan_updated" }, { timestamp: "nonsense", action: "plan_updated" }], { now: NOW })).toEqual([]);
  });
});

describe("planChangeLedger — a drift baseline is not a change", () => {
  it("leaves Blot's silent baseline notes out", () => {
    const now = Date.parse("2026-10-30T00:00:00Z");
    const log = [{ action: "drift_baseline", by: "blot", field: "placement_mode", entity_id: "as1", to: "manual", timestamp: "2026-10-29T00:00:00Z" }];
    expect(planChangeLedger(log, { now })).toEqual([]);
  });
});
