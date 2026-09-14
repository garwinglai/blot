import { describe, it, expect, vi } from "vitest";
import { advanceCampaignFlow, CONTINUE_WITHOUT_TEXT } from "../advanceCampaignFlow";
import { mergeIntake } from "../research/researchRecord";

/** An in-memory conversations row that mergeConversationKey can read and write. */
function fakeSupabase(metadata = {}) {
  const row = { metadata };
  const chain = {
    select: () => chain, eq: () => chain,
    maybeSingle: async () => ({ data: { metadata: row.metadata }, error: null }),
    update: (patch) => { row.metadata = patch.metadata; return { eq: () => ({ eq: async () => ({ error: null }) }) }; },
  };
  return { from: () => chain, row };
}

const t = (text) => [{ role: "assistant", content: "What can you spend and what do you want?" }, { role: "user", content: text }];
const gathered = (gaps = []) => vi.fn(async () => ({ sections: { product: { found: true } }, gaps, blindTo: [], cacheUpdates: { past_meta_ad_sets: { at: "t" } }, progressRows: [] }));
const args = (supabase, over = {}) => ({ supabase, userId: "u1", conversationId: "c1", conversation: { metadata: supabase.row.metadata }, productId: "p1", ...over });

describe("advanceCampaignFlow", () => {
  it("waits for budget and goal before reading anything", async () => {
    const supabase = fakeSupabase();
    const gather = gathered();
    const out = await advanceCampaignFlow(args(supabase, { transcript: t("let's do it"), extract: async () => ({}), gather }));
    expect(gather).not.toHaveBeenCalled();
    expect(out.gathered).toBe(false);
  });

  it("reads and saves research the turn the intake completes", async () => {
    const supabase = fakeSupabase();
    const gather = gathered([{ id: "margin" }]);
    const extract = async () => ({ daily_budget_cents: 30000, goal: "trial signups" });
    const out = await advanceCampaignFlow(args(supabase, { transcript: t("$300/day, trial signups"), extract, gather }));
    expect(out.gathered).toBe(true);
    expect(supabase.row.metadata.strategist_cache.past_meta_ad_sets).toBeTruthy();
    expect(supabase.row.metadata.campaign_research).toMatchObject({ product_id: "p1", intake: { daily_budget_cents: 30000, goal: "trial signups" }, gaps: [{ id: "margin" }] });
  });

  it("marks the gaps waved through from the button without calling a model", async () => {
    const supabase = fakeSupabase({ campaign_research: { product_id: "p1", intake: { daily_budget_cents: 30000, goal: "x" }, gaps: [{ id: "margin" }] } });
    const extract = vi.fn();
    const out = await advanceCampaignFlow(args(supabase, { transcript: t(CONTINUE_WITHOUT_TEXT), extract, gather: gathered() }));
    expect(extract).not.toHaveBeenCalled();
    expect(out.research.continued_without_at).toBeTruthy();
  });

  it("does nothing once research is settled", async () => {
    const supabase = fakeSupabase({ campaign_research: { product_id: "p1", gaps: [] } });
    const extract = vi.fn();
    await advanceCampaignFlow(args(supabase, { transcript: t("looks good"), extract }));
    expect(extract).not.toHaveBeenCalled();
  });

  it("keeps a wave-through across a re-read that found nothing new", async () => {
    const supabase = fakeSupabase({ campaign_research: { product_id: "p1", intake: { daily_budget_cents: 30000, goal: "x" }, gaps: [{ id: "margin" }, { id: "voice" }] } });
    await advanceCampaignFlow(args(supabase, { transcript: t("done"), extract: async () => ({}), gather: gathered([{ id: "margin" }]) }));
    expect(supabase.row.metadata.campaign_research.continued_without_at).toBeNull();
    supabase.row.metadata.campaign_research.continued_without_at = "t";
    const { persistResearch } = await import("../research/researchRecord");
    await persistResearch({ ...args(supabase), intake: {}, sections: {}, gaps: [{ id: "margin" }] });
    expect(supabase.row.metadata.campaign_research.continued_without_at).toBe("t");
    await persistResearch({ ...args(supabase), intake: {}, sections: {}, gaps: [{ id: "meta_connection" }] });
    expect(supabase.row.metadata.campaign_research.continued_without_at).toBeNull();
  });
});

describe("mergeIntake", () => {
  it("lets a new budget replace the old one and keeps what this turn didn't mention", () => {
    const saved = { daily_budget_cents: 30000, goal: "trial signups", objective: null };
    expect(mergeIntake(saved, { daily_budget_cents: 50000 })).toMatchObject({ daily_budget_cents: 50000, goal: "trial signups" });
    expect(mergeIntake(saved, { objective_named: "LEADS" })).toMatchObject({ daily_budget_cents: 30000, objective: "LEADS" });
  });
});
