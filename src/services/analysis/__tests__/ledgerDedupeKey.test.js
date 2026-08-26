import { describe, it, expect } from "vitest";
import { ledgerDedupeKey } from "../ledgerUpsert";

/**
 * This key is what stops a re-emitted advisory from duplicating the open card it continues.
 * It has to produce the SAME string for two different shapes: the advisory the analyzer just
 * wrote, and the DB row of the card already on the owner's board.
 *
 * ⚠️ Those two shapes keep fact_key in different places, and that broke the key for exactly the
 * case it exists for. A DB row has a top-level `fact_key` column, but recordAnalysisOutcome only
 * writes it when the owner ANSWERS — so an open, unanswered question has a null column and the
 * model's declaration sitting in `signal_data.fact_key`. Reading only the column keyed the open
 * row by its TITLE while the re-emitted advisory keyed by `fact:<key>`, so they never matched.
 *
 * Confirmed against live rows on 2026-08-26: the open question "What share of free trials become
 * paid?" had fact_key = null and signal_data.fact_key = "lead_close_rate". No duplicate had
 * appeared yet only because that run kept the card through `worklist` instead of re-emitting it —
 * the backstop was broken with nothing to show for it.
 */
describe("ledgerDedupeKey — one key across both shapes", () => {
  // The exact live pair that exposed the mismatch.
  const advisory = { kind: "question", title: "What share of free trials become paid?", fact_key: "lead_close_rate" };
  const openRow = {
    kind: "question",
    title: "What share of free trials become paid?",
    fact_key: null, // the answer-time column, still empty
    signal_data: { source: "on_demand_report", fact_key: "lead_close_rate", answer_kind: "ratio" },
  };

  it("matches a re-emitted question to its own unanswered open card", () => {
    expect(ledgerDedupeKey(advisory)).toBe("fact:lead_close_rate");
    expect(ledgerDedupeKey(openRow)).toBe(ledgerDedupeKey(advisory));
  });

  it("still matches once the owner has answered and the column is filled", () => {
    // recordAnalysisOutcome writes the top-level column on answer; both sources must agree.
    const answered = { ...openRow, fact_key: "lead_close_rate" };
    expect(ledgerDedupeKey(answered)).toBe("fact:lead_close_rate");
  });

  it("falls back to the normalized title when there is no durable fact either side", () => {
    // Manual tasks and plain checks carry no fact_key at all, in advisory or row form.
    const task = { kind: "manual_task", title: "Fix the page to capture leads" };
    const taskRow = { kind: "manual_task", title: "  Fix The Page To Capture Leads ", fact_key: null, signal_data: { source: "on_demand_report" } };
    expect(ledgerDedupeKey(task)).toBe("title:fix the page to capture leads");
    expect(ledgerDedupeKey(taskRow)).toBe(ledgerDedupeKey(task));
  });

  it("keys two different durable questions apart", () => {
    expect(ledgerDedupeKey({ title: "a", signal_data: { fact_key: "lead_close_rate" } })).not.toBe(
      ledgerDedupeKey({ title: "a", signal_data: { fact_key: "aov" } }),
    );
  });

  it("survives a row with no signal_data at all", () => {
    expect(ledgerDedupeKey({ title: "Check the pixel" })).toBe("title:check the pixel");
    expect(ledgerDedupeKey({ title: null, signal_data: null })).toBe("title:");
  });
});
