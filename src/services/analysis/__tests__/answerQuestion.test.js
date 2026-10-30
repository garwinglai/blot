import { describe, it, expect } from "vitest";
import { readNumber, buildAnswerUpdate } from "../answerQuestion";

const NOW = "2026-10-28T12:00:00Z";
const question = (signal_data = {}) => ({ kind: "question", status: "open", signal_data });

describe("readNumber", () => {
  it.each([
    ["25%", 25],
    ["about 30 percent", 30],
    ["$1,200", 1200],
    ["$2.5k", 2500],
    ["1 in 4", 0.25],
    ["3 out of 10", 0.3],
    ["20-30%", 25],
    ["3 to 4 months", 3.5],
    ["no idea", null],
  ])("%s → %s", (text, want) => {
    expect(readNumber(text)).toBe(want);
  });
});

describe("buildAnswerUpdate", () => {
  it("saves a plain answer as text, with no fact", () => {
    const { update, fact } = buildAnswerUpdate(question(), "  We only sell in Texas ", NOW);
    expect(update).toMatchObject({ status: "answered", resolved_at: NOW, answer_text: "We only sell in Texas" });
    expect(update.signal_data.answered_by).toBe("owner");
    expect(update.is_durable_fact).toBeUndefined();
    expect(fact).toBeUndefined();
  });

  it("stores a close rate as a fraction the economics read", () => {
    const { update, fact } = buildAnswerUpdate(question({ fact_key: "lead_close_rate", answer_kind: "ratio" }), "about 25%", NOW);
    expect(update).toMatchObject({ is_durable_fact: true, fact_key: "lead_close_rate", fact_value: 0.25, fact_unit: "ratio", fact_scope: "business" });
    expect(update.answer_text).toBe("about 25%");
    expect(fact).toEqual({ key: "lead_close_rate", value: 0.25, unit: "ratio" });
  });

  // A goal is what ONE campaign is held to. Saved business-wide it would become every campaign's bar.
  it("stores a goal on this campaign only, accepted straight from Blot's pre-filled suggestion", () => {
    const { update } = buildAnswerUpdate(question({ fact_key: "goal_cost_per_result_cents", answer_kind: "dollars", suggested_value: 38 }), "$38.00", NOW);
    expect(update).toMatchObject({ is_durable_fact: true, fact_key: "goal_cost_per_result_cents", fact_value: 3800, fact_unit: "cents", fact_scope: "campaign" });
  });

  it("stores money in cents, converted once here", () => {
    const { update } = buildAnswerUpdate(question({ fact_key: "avg_sale_value_cents", answer_kind: "dollars" }), "$250", NOW);
    expect(update.fact_value).toBe(25000);
    expect(update.fact_unit).toBe("cents");
  });

  it("refuses a numeric question answered with no number, rather than saving 0", () => {
    const out = buildAnswerUpdate(question({ fact_key: "lead_close_rate", answer_kind: "ratio" }), "not sure", NOW);
    expect(out.update).toBeUndefined();
    expect(out.error).toMatch(/number/);
  });

  it("refuses an empty answer", () => {
    expect(buildAnswerUpdate(question(), "   ", NOW).error).toBeTruthy();
  });
});
