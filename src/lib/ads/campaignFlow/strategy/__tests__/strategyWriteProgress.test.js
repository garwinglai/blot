import { describe, it, expect } from "vitest";
import { createStrategyWriteProgress } from "../strategyWriteProgress";

const STRATEGY = JSON.stringify({
  findings: [{ claim: "The pixel's \"objective\": 94 leads", source: "account" }],
  objective: "LEADS", objective_why: "Signups", daily_budget_cents: 5000, budget_origin: "owner_stated",
  goal_cost_per_result_cents: 4000, goal_cost_basis: "category_estimate", goal_cost_why: "Benchmarks",
  buyer: { who: "Owners" }, awareness: "problem_aware",
  test_plan: { question: "Which angle", compares: "angles", judged_on: "results" }, offer: null,
  ads: [{ angle: "AI runs \"your\" ads", hook: "h" }, { angle: "Skip the agency", hook: "h" }],
  duration_days: 30, audience: { mode: "advantage_plus", interests: [], reason: "r" },
  watch_plan: [{ stretch: "Every day", watch: "w", triggers: [] }],
});

/** Streams the strategy in small pieces, the way the tool input arrives. */
function stream(progress, text, size = 7) {
  let rows = null;
  progress.feed({ type: "reasoning-delta", text: "hmm" });
  progress.feed({ type: "tool-input-start", id: "t1", toolName: "propose_strategy" });
  for (let i = 0; i < text.length; i += size) {
    rows = progress.feed({ type: "tool-input-delta", id: "t1", delta: text.slice(i, i + size) }) || rows;
  }
  return progress.feed({ type: "tool-input-end", id: "t1" }) || rows;
}

describe("createStrategyWriteProgress", () => {
  it("adds a row as each section and each ad starts arriving, and ticks them all off when the input ends", () => {
    const rows = stream(createStrategyWriteProgress(), STRATEGY);
    expect(rows.map((r) => r.label)).toEqual([
      "Thinking through what the research found",
      "Picking out the findings the strategy rests on",
      "Choosing the campaign type and budget",
      "Setting what a result should cost",
      "Working out who the ads speak to",
      "Deciding what the test compares",
      'Writing ad 1: AI runs "your" ads',
      "Writing ad 2: Skip the agency",
      "Choosing the window to watch it over",
      "Choosing who Meta shows the ads to",
      "Planning how to run it once it's live",
    ]);
    expect(rows.every((r) => r.status === "done")).toBe(true);
  });

  it("finds a key split across deltas, one character at a time", () => {
    const rows = stream(createStrategyWriteProgress(), STRATEGY, 1);
    expect(rows).toHaveLength(11);
  });

  it("leaves a rewrite after the numbers check to its own status", () => {
    const progress = createStrategyWriteProgress();
    stream(progress, STRATEGY);
    progress.feed({ type: "tool-call", toolName: "propose_strategy" });
    expect(progress.feed({ type: "tool-input-start", id: "t2", toolName: "propose_strategy" })).toBeNull();
    expect(progress.feed({ type: "tool-input-delta", id: "t2", delta: STRATEGY })).toBeNull();
  });
});
