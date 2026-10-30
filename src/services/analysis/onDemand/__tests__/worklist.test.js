/**
 * Each read reconciles the open board: it sees every card's exact change and can keep, adjust
 * or retire it. Nothing here decides for Blot; these lock in that its decision lands.
 */
import { describe, it, expect, vi } from "vitest";
import { cardChange, worklistUpdate, applyWorklistDecisions, reviseOpenMoves } from "../worklist";

const move = { id: "m1", table: "lifecycle_actions", action_type: "scale_budget" };
const check = { id: "l1", table: "analysis_ledger" };
const blank = { summary: "", budget: 0, audience: "", age_min: 0, age_max: 0, targets: [] };

describe("cardChange", () => {
  it("shows the read a card's change in the terms it writes one (dollars)", () => {
    expect(cardChange({ summary: "Raise to $120", budget_cents: 12000 })).toEqual({ summary: "Raise to $120", budget: 120 });
    expect(cardChange({ publisher_platforms: ["facebook"] })).toEqual({ targets: ["facebook"] });
    expect(cardChange({ age_min: 25, genders: "women", advantage_audience: false })).toEqual({ age_min: 25, targets: ["advantage_off", "women"] });
    expect(cardChange({ us_states: ["TX"] })).toEqual({ targets: ["US-TX"] });
    expect(cardChange({})).toBeNull();
  });
});

describe("worklistUpdate", () => {
  it("retires a card with Blot's reason, leaving its change as it was", () => {
    const u = worklistUpdate({ ref: "w1", cleared: true, clear_reason: "The owner already set it to $115", revised_change: { ...blank, summary: "x" } }, move, { runAt: "T" });
    expect(u).toEqual({ status: "cleared", resolved_at: "T", resolution_reason: "The owner already set it to $115" });
  });

  it("adjusts a kept card's change to the one Blot would make now", () => {
    const u = worklistUpdate({ ref: "w1", priority_rank: 2, cleared: false, revised_why: "", revised_change: { ...blank, summary: "Raise from $115 to $130", budget: 130 } }, move, {});
    expect(u).toEqual({ priority_rank: 2, proposed_value: { summary: "Raise from $115 to $130", budget_cents: 13000 } });
  });

  it("leaves the change alone when the summary is empty", () => {
    expect(worklistUpdate({ ref: "w1", priority_rank: 1, cleared: false, revised_why: "", revised_change: blank }, move, {}))
      .toEqual({ priority_rank: 1 });
  });

  it("rewrites a check's reason but never gives it a change", () => {
    const u = worklistUpdate({ ref: "w2", cleared: false, revised_why: "New reason", revised_change: { ...blank, summary: "x" } }, check, {});
    expect(u).toEqual({ detail: "New reason" });
  });
});

describe("applyWorklistDecisions", () => {
  it("writes each decision and logs the cards the read skipped", async () => {
    const updates = [];
    const q = { update: (u) => { updates.push(u); return q; }, eq: () => q, then: (r) => r({ error: null }) };
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    await applyWorklistDecisions({ from: () => q }, "u", [{ ref: "w1", priority_rank: 3, cleared: false }], { w1: move, w2: check }, "T");
    expect(updates).toEqual([{ priority_rank: 3 }]);
    expect(warn.mock.calls[0][0]).toMatch(/left 1 open card\(s\) undecided: w2/);
    warn.mockRestore();
  });
});

describe("reviseOpenMoves", () => {
  it("updates the open card when a move is recommended again, instead of dropping the new call", async () => {
    const calls = [];
    const signal = { title: "Raise it", executed: null };
    const q = { update: (u) => { calls.push(u); return q; }, select: () => q, eq: () => q, maybeSingle: async () => ({ data: { signal_data: signal } }), then: (r) => r({ error: null }) };
    const open = new Map([["campaign:C:scale_budget", "m1"]]);
    await reviseOpenMoves({ from: () => q }, "u", [
      { entityType: "campaign", entityId: "C", actionType: "scale_budget", reasoning: "Still worth it", priorityRank: 1, proposedValue: { summary: "Raise to $130", budget_cents: 13000 }, signalData: {} },
      { entityType: "ad", entityId: "A", actionType: "kill_ad", reasoning: "New", proposedValue: {} },
    ], open, "C");
    expect(calls).toEqual([{ reasoning: "Still worth it", priority_rank: 1, proposed_value: { summary: "Raise to $130", budget_cents: 13000 }, signal_data: signal }]);
  });

  // Cautions describe today's facts, so a revised card carries this run's, and loses stale ones.
  it("replaces the card's cautions with this run's and keeps the rest of its signal data", async () => {
    const calls = [];
    const stale = { title: "Pause it", cautions: [{ kind: "few_results", results: 4 }] };
    const q = { update: (u) => { calls.push(u); return q; }, select: () => q, eq: () => q, maybeSingle: async () => ({ data: { signal_data: stale } }), then: (r) => r({ error: null }) };
    const open = new Map([["ad:A:kill_ad", "m2"]]);
    const fresh = (cautions) => [{ entityType: "ad", entityId: "A", actionType: "kill_ad", reasoning: "Still losing", proposedValue: {}, signalData: cautions ? { cautions } : {} }];
    await reviseOpenMoves({ from: () => q }, "u", fresh([{ kind: "learning" }]), open, "C");
    await reviseOpenMoves({ from: () => q }, "u", fresh(null), open, "C");
    expect(calls[0].signal_data).toEqual({ title: "Pause it", cautions: [{ kind: "learning" }] });
    expect(calls[1].signal_data).toEqual({ title: "Pause it" });
  });
});
