/**
 * The tradeoffs the owner reads, assembled rather than retold.
 *
 * ⚠️ FOUR WERE RAISED AND TWO WERE SAID (live 2026-09-23). Every warning below is the
 * exact text off that conversation's strategy record. The two the handoff dropped are the
 * two that undercut the campaign it had just built: the offer's cost was unconfirmed, and
 * a winner could not be called inside the window. The maths was right, the sentences were
 * written, the prompt carried them under "TRADEOFFS THE OWNER HAS TO HEAR" — and the only
 * step that could fail was the one that asked a model to repeat something.
 */
import { describe, it, expect } from "vitest";
import { renderTradeoffs } from "../renderTradeoffs";

const LIVE = [
  { code: "budget_below_learning_floor", say: "At the benchmark cost the budget is under what Meta needs to finish learning, so early costs will swing. The real cost the test finds decides how far off that is." },
  { code: "lead_value_unknown", say: "A lead isn't a paying customer. Without knowing how many leads become customers, cost per lead can't be judged against the profit on a sale, so there is no cost at which to scale or pause yet." },
  { code: "offer_cost_unconfirmed", say: "Break-even after the offer rests on a margin cost nobody has confirmed." },
  { code: "call_after_window", say: "At the goal cost each angle brings in about 7 leads over the 30-day window, and calling a winner takes about 25 each. At this pace that is about 108 days, so the window gives an early read and the call lands after it." },
];

const bullets = (out) => out.split("\n").filter((l) => l.startsWith("- "));

const record = (warnings) => ({ version: 1, product_id: "p1", current: 1, versions: [{ n: 1, warnings, strategy: {} }] });

describe("the tradeoffs block", () => {
  it("prints every one the plan raised, including the two that went missing", () => {
    const out = renderTradeoffs(record(LIVE));
    for (const w of LIVE) expect(out, w.code).toContain(w.say);
    expect(bullets(out)).toHaveLength(4);
  });

  it("is verbatim, because the sentence was already written by the check that found it", () => {
    expect(renderTradeoffs(record([LIVE[2]]))).toBe(
      "**The tradeoffs in this plan**\n- Break-even after the offer rests on a margin cost nobody has confirmed.",
    );
  });

  /** Two checks reaching the same conclusion is two findings; printing it twice is a stutter. */
  it("says a thing once", () => {
    expect(bullets(renderTradeoffs(record([LIVE[0], { ...LIVE[0] }])))).toHaveLength(1);
  });

  // A clean plan adds no furniture: the heading exists to introduce something.
  it("says nothing when there is nothing to say", () => {
    expect(renderTradeoffs(record([]))).toBe("");
    expect(renderTradeoffs(null)).toBe("");
    expect(renderTradeoffs(record([{ code: "empty", say: "   " }]))).toBe("");
  });
});
