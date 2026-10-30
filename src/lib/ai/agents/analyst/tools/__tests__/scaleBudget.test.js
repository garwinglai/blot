import { describe, it, expect, vi } from "vitest";
import { createScaleBudgetTool } from "../scaleBudget";

// Minimal Supabase stub — every terminal call (and any point we await) resolves
// to { data: dailyRows }. Non-terminal calls return the builder so chaining works.
function makeSupabase({ dailyRows = [] } = {}) {
  function makeBuilder() {
    const result = { data: dailyRows };
    const builder = {
      select() { return builder; },
      eq() { return builder; },
      gte() { return builder; },
      lt() { return builder; },
      lte() { return builder; },
      gt() { return builder; },
      order() { return builder; },
      limit() { return Promise.resolve(result); },
      // Make the builder awaitable — matches Supabase's thenable query builder
      then(onFulfilled, onRejected) { return Promise.resolve(result).then(onFulfilled, onRejected); },
    };
    return builder;
  }
  return { from() { return makeBuilder(); } };
}

function extractPayload(jsonString) {
  return JSON.parse(jsonString).pending_action.payload;
}

describe("scaleBudget tool", () => {
  const base = {
    entity_type: "campaign",
    entity_id: "123",
    entity_name: "Test campaign",
    reason: "ROAS sustained 2.1x for 4 days per context.",
  };

  it("errors when no campaign context", async () => {
    const tool = createScaleBudgetTool({ hasCampaignContext: false });
    const out = await tool.execute({ ...base, current_budget_cents: 2000, new_budget_cents: 2500 });
    expect(JSON.parse(out).error).toMatch(/open one of your campaigns first/i);
  });

  it("errors when new equals current (no-op)", async () => {
    const tool = createScaleBudgetTool({ hasCampaignContext: true });
    const out = await tool.execute({ ...base, current_budget_cents: 2000, new_budget_cents: 2000 });
    expect(JSON.parse(out).error).toMatch(/nothing to change/i);
  });

  it("surfaces card with no warnings when within all thresholds and no data", async () => {
    const tool = createScaleBudgetTool({
      hasCampaignContext: true,
      supabase: makeSupabase({ dailyRows: [] }),
      userId: "u1",
      plan: { scaling_history: [] },
    });
    const out = await tool.execute({ ...base, current_budget_cents: 2000, new_budget_cents: 2200 });
    const payload = extractPayload(out);
    expect(payload.action_type).toBe("scale");
    expect(payload.increase_pct).toBe(10);
    expect(payload.warnings).toEqual([]);
    expect(payload.baseline_cpa_cents).toBeNull();
  });

  it("surfaces ONE magnitude warning (not error) past the common 20% step, never credited to Meta", async () => {
    const tool = createScaleBudgetTool({
      hasCampaignContext: true,
      supabase: makeSupabase({ dailyRows: [] }),
      userId: "u1",
      plan: { scaling_history: [] },
    });
    const out = await tool.execute({ ...base, current_budget_cents: 2000, new_budget_cents: 3000 });
    const payload = extractPayload(out);
    expect(payload.increase_pct).toBe(50);
    // Phase 4I.1: magnitude warnings deduped into one severity-adaptive warning.
    // 20–50%: a common buyer habit, not a Meta rule. Meta publishes no cutoff.
    const magnitude = payload.warnings.filter((w) => /bigger step|big jump/i.test(w.headline || ""));
    expect(magnitude.length).toBe(1);
    expect(magnitude[0].headline).toMatch(/bigger step than many buyers take/i);
    expect(magnitude[0].source).toBe("practitioner_consensus");
    expect(magnitude[0].text).toMatch(/doesn't publish a cutoff/i);
    expect(magnitude[0].text).not.toMatch(/[;—]/);
  });

  it("surfaces ONE stronger magnitude warning when increase exceeds 50%", async () => {
    const tool = createScaleBudgetTool({
      hasCampaignContext: true,
      supabase: makeSupabase({ dailyRows: [] }),
      userId: "u1",
      plan: { scaling_history: [] },
    });
    const out = await tool.execute({ ...base, current_budget_cents: 2000, new_budget_cents: 5000 });
    const payload = extractPayload(out);
    expect(payload.increase_pct).toBe(150);
    // Above 50% the single warning steps up to "big jump" framing + practitioner sources.
    const magnitude = payload.warnings.filter((w) => /bigger step|big jump/i.test(w.headline || ""));
    expect(magnitude.length).toBe(1);
    expect(magnitude[0].headline).toMatch(/big jump/i);
    expect(magnitude[0].source).toBe("practitioner_consensus");
    expect(magnitude[0].text).toMatch(/two steps of about \+75%/i);
  });

  it("surfaces cooldown warning when recent scaling_history entry exists", async () => {
    const recentScale = new Date(Date.now() - 12 * 3600 * 1000).toISOString();
    const tool = createScaleBudgetTool({
      hasCampaignContext: true,
      supabase: makeSupabase({ dailyRows: [] }),
      userId: "u1",
      plan: {
        scaling_history: [{
          scaled_at: recentScale,
          entity_type: "campaign",
          entity_id: "123",
          baseline_cpa_cents: 1200,
          new_budget_cents: 2000,
          reverted_at: null,
        }],
      },
    });
    const out = await tool.execute({ ...base, current_budget_cents: 2000, new_budget_cents: 2200 });
    const payload = extractPayload(out);
    const cooldown = payload.warnings.find((w) => /too soon to scale/i.test(w.headline));
    expect(cooldown).toBeDefined();
    // Phase 4E.1: cooldown warnings now cite adaptive math (Cohen + practitioner),
    // replacing the static practitioner-only default.
    expect(cooldown.source).toBe("adaptive_math");
    expect(cooldown.sources_cited).toContain("Cohen (1988)");
  });

  it("does NOT surface cooldown warning when scaling_history entry was reverted", async () => {
    const recentScale = new Date(Date.now() - 12 * 3600 * 1000).toISOString();
    const tool = createScaleBudgetTool({
      hasCampaignContext: true,
      supabase: makeSupabase({ dailyRows: [] }),
      userId: "u1",
      plan: {
        scaling_history: [{
          scaled_at: recentScale,
          entity_type: "campaign",
          entity_id: "123",
          baseline_cpa_cents: 1200,
          new_budget_cents: 2000,
          reverted_at: new Date().toISOString(),
        }],
      },
    });
    const out = await tool.execute({ ...base, current_budget_cents: 2000, new_budget_cents: 2200 });
    const payload = extractPayload(out);
    const cooldown = payload.warnings.find((w) => /too soon to scale/i.test(w.headline));
    expect(cooldown).toBeUndefined();
  });

  it("computes baseline CPA from trailing 7d metrics", async () => {
    const rows = [
      { date: "2026-04-15", spend_cents: 2000, conversions: 2, effective_status: "ACTIVE" },
      { date: "2026-04-16", spend_cents: 2000, conversions: 1, effective_status: "ACTIVE" },
      { date: "2026-04-17", spend_cents: 2000, conversions: 1, effective_status: "ACTIVE" },
    ];
    const tool = createScaleBudgetTool({
      hasCampaignContext: true,
      supabase: makeSupabase({ dailyRows: rows }),
      userId: "u1",
      plan: { scaling_history: [] },
    });
    const out = await tool.execute({ ...base, current_budget_cents: 2000, new_budget_cents: 2200 });
    const payload = extractPayload(out);
    // total spend 6000 / total conversions 4 = 1500 cents baseline
    expect(payload.baseline_cpa_cents).toBe(1500);
    expect(payload.baseline_source).toBe("trailing_7d");
  });

  it("surfaces relearning warning (not error) when a >20% scale happened in the last few days", async () => {
    // A +50% change 2 days ago may have restarted learning; changing again muddies what it did.
    const recentBigScale = new Date(Date.now() - 2 * 86400 * 1000).toISOString();
    const tool = createScaleBudgetTool({
      hasCampaignContext: true,
      supabase: makeSupabase({ dailyRows: [] }),
      userId: "u1",
      plan: {
        scaling_history: [{
          scaled_at: recentBigScale,
          entity_type: "campaign",
          entity_id: "123",
          previous_budget_cents: 2000,
          new_budget_cents: 3000, // +50% → resets learning
          reverted_at: null,
        }],
      },
    });
    const out = await tool.execute({ ...base, current_budget_cents: 3000, new_budget_cents: 3300 });
    const payload = extractPayload(out);
    const learning = payload.warnings.find((w) => /changed recently/i.test(w.headline || ""));
    expect(learning).toBeDefined();
    expect(learning.source).toBe("practitioner_consensus");
    expect(learning.text).toMatch(/may have restarted/i);
    // Card still surfaces — no error
    expect(JSON.parse(out).error).toBeUndefined();
  });

  it("does NOT surface a relearning warning for a small recent change", async () => {
    const recentSmallScale = new Date(Date.now() - 1 * 86400 * 1000).toISOString();
    const tool = createScaleBudgetTool({
      hasCampaignContext: true,
      supabase: makeSupabase({ dailyRows: [] }),
      userId: "u1",
      plan: {
        scaling_history: [{
          scaled_at: recentSmallScale,
          entity_type: "campaign",
          entity_id: "123",
          previous_budget_cents: 2000,
          new_budget_cents: 2200, // +10% → no learning reset
          reverted_at: null,
        }],
      },
    });
    const out = await tool.execute({ ...base, current_budget_cents: 2200, new_budget_cents: 2400 });
    const payload = extractPayload(out);
    expect(payload.warnings.find((w) => /relearning/i.test(w.headline || ""))).toBeUndefined();
  });
});
