import { describe, it, expect, vi } from "vitest";
import { advanceCampaignFlow, ownerWentAhead } from "../advanceCampaignFlow";
import { mergeIntake, CONTINUE_WITHOUT_TEXT } from "../research/researchRecord";
import { productPatch, economicsPatch } from "../research/saveProductFacts";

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
// A product with every detail the product step asks for, so research runs the turn intake completes.
const COMPLETE = { id: "p1", title: "Blot", price_cents: 5900, margin_percent: 75, product_url: "https://blot.dev", product_type: "physical_product" };
const args = (supabase, over = {}) => ({ supabase, userId: "u1", conversationId: "c1", conversation: { metadata: supabase.row.metadata }, productId: "p1", loadProduct: async () => COMPLETE, ...over });

describe("advanceCampaignFlow", () => {
  it("waits for budget and goal before reading anything", async () => {
    const supabase = fakeSupabase();
    const gather = gathered();
    const out = await advanceCampaignFlow(args(supabase, { transcript: t("let's do it"), extract: async () => ({}), gather }));
    expect(gather).not.toHaveBeenCalled();
    expect(out.gathered).toBe(false);
  });

  it("reads intake with no product picked, and researches nothing", async () => {
    const supabase = fakeSupabase();
    const gather = gathered();
    const out = await advanceCampaignFlow(args(supabase, { productId: null, transcript: t("$300/day, more trial signups"), extract: async () => ({ daily_budget_cents: 30000, goal: "trial signups" }), gather }));
    expect(gather).not.toHaveBeenCalled();
    expect(out.intake).toMatchObject({ daily_budget_cents: 30000, goal: "trial signups" });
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

  /** Live 2026-09-15 (7d5df207): "continue" and "yes" never moved past the open gap, and Blot looped. */
  it("takes the owner going ahead in their own words, and a yes to the offer", () => {
    const offer = `How many become paying customers? [${CONTINUE_WITHOUT_TEXT}](/action/say?text=${encodeURIComponent(CONTINUE_WITHOUT_TEXT)})`;
    const after = (blot, owner) => [{ role: "assistant", content: blot }, { role: "user", content: owner }];
    for (const ahead of ["continue", "these are good, you can generate", "go ahead", "skip it"]) {
      expect(ownerWentAhead(after("Anything else?", ahead)), ahead).toBe(true);
    }
    expect(ownerWentAhead(after(offer, "yes"))).toBe(true);
    expect(ownerWentAhead(after("Did you mean monthly?", "yes"))).toBe(false);
    expect(ownerWentAhead(after(offer, "1, then go ahead"))).toBe(false);
    expect(ownerWentAhead(after(offer, "don't continue yet"))).toBe(false);
  });

  it("does nothing once research is settled", async () => {
    const supabase = fakeSupabase({ campaign_research: { product_id: "p1", gaps: [] } });
    const extract = vi.fn();
    await advanceCampaignFlow(args(supabase, { transcript: t("looks good"), extract }));
    expect(extract).not.toHaveBeenCalled();
  });

  it("records the owner's go on the strategy Blot just put to them", async () => {
    const strategy = { version: 2, product_id: "p1", current: 1, versions: [{ n: 1 }], agreed_at: null, agreed_version: null };
    const proposed = [{ role: "assistant", content: "That's the plan. [Go](/action/go)" }];

    const asked = fakeSupabase({ campaign_research: { product_id: "p1", gaps: [] }, campaign_strategy: { ...strategy } });
    const out = await advanceCampaignFlow(args(asked, { transcript: [...proposed, { role: "user", content: "Go" }] }));
    expect(out.strategy).toMatchObject({ agreed_version: 1, agreed_owner_said: "Go" });

    const changed = fakeSupabase({ campaign_research: { product_id: "p1", gaps: [] }, campaign_strategy: { ...strategy } });
    const kept = await advanceCampaignFlow(args(changed, { transcript: [...proposed, { role: "user", content: "yes but make it $400 a day and drop ad 3" }] }));
    expect(kept.strategy.agreed_at).toBeNull();
  });

  it("records a tap on the go button, whose label names the next step", async () => {
    const ads = [{ creative_source: "generate" }, { creative_source: "owner_asset", asset_id: "a1" }];
    const strategy = { version: 2, product_id: "p1", current: 1, versions: [{ n: 1, strategy: { ads } }], agreed_at: null, agreed_version: null };
    const offered = [{ role: "assistant", content: "That's the plan.\n\n[Approve and draft the ad images](/action/go)" }];
    const supabase = fakeSupabase({ campaign_research: { product_id: "p1", gaps: [] }, campaign_strategy: strategy });
    const out = await advanceCampaignFlow(args(supabase, { transcript: [...offered, { role: "user", content: "Approve and draft the ad images" }] }));
    expect(out.strategy).toMatchObject({ agreed_version: 1, agreed_owner_said: "Approve and draft the ad images" });
  });

  it("keeps a wave-through across a re-read that found nothing new", async () => {
    const supabase = fakeSupabase({ campaign_research: { product_id: "p1", intake: { daily_budget_cents: 30000, goal: "x" }, gaps: [{ id: "margin" }, { id: "voice" }] } });
    await advanceCampaignFlow(args(supabase, { transcript: t("I added the voice"), extract: async () => ({}), gather: gathered([{ id: "margin" }]) }));
    expect(supabase.row.metadata.campaign_research.continued_without_at).toBeNull();
    supabase.row.metadata.campaign_research.continued_without_at = "t";
    const { persistResearch } = await import("../research/researchRecord");
    await persistResearch({ ...args(supabase), intake: {}, sections: {}, gaps: [{ id: "margin" }] });
    expect(supabase.row.metadata.campaign_research.continued_without_at).toBe("t");
    await persistResearch({ ...args(supabase), intake: {}, sections: {}, gaps: [{ id: "meta_connection" }] });
    expect(supabase.row.metadata.campaign_research.continued_without_at).toBeNull();
  });
});

// The product's own details come first, in their own message, before anything is researched.
describe("the product step", () => {
  const noLink = { ...COMPLETE, product_url: null, product_type: "subscription" };
  const linkGap = { id: "product_url", label: "Product website link" };
  const askedLink = () => fakeSupabase({ campaign_product_check: { product_id: "p1", intake: { daily_budget_cents: 5000, goal: "more free trial signups" }, gaps: [linkGap], continued_without_at: null } });

  it("asks for missing product details before researching anything", async () => {
    const supabase = fakeSupabase();
    const gather = gathered();
    const out = await advanceCampaignFlow(args(supabase, { transcript: t("$50/day, more sales"), extract: async () => ({ daily_budget_cents: 5000, goal: "more sales" }), gather, loadProduct: async () => ({ ...COMPLETE, price_cents: null, product_url: null }) }));
    expect(gather).not.toHaveBeenCalled();
    expect(out.productCheck.gaps.map((g) => g.id)).toEqual(["price", "product_url"]);
    expect(out.research).toBeNull();
  });

  it("researches the same turn when nothing about the product is missing", async () => {
    const supabase = fakeSupabase();
    const gather = gathered();
    const out = await advanceCampaignFlow(args(supabase, { transcript: t("$50/day, more sales"), extract: async () => ({ daily_budget_cents: 5000, goal: "more sales" }), gather }));
    expect(gather).toHaveBeenCalled();
    expect(out.productCheck.gaps).toEqual([]);
  });

  it("drops the link when they say leads go to an Instant Form, then researches", async () => {
    const gather = gathered();
    const out = await advanceCampaignFlow(args(askedLink(), { transcript: t("just use an instant form"), extract: async () => ({ lead_destination: "INSTANT_FORM" }), gather, loadProduct: async () => noLink }));
    expect(gather).toHaveBeenCalled();
    expect(out.closedGaps).toEqual(["Product website link"]);
  });

  it("goes ahead without them on the button, and research notes what was skipped", async () => {
    const supabase = askedLink();
    const extract = vi.fn();
    const gather = gathered();
    await advanceCampaignFlow(args(supabase, { transcript: t(CONTINUE_WITHOUT_TEXT), extract, gather, loadProduct: async () => noLink }));
    expect(extract).not.toHaveBeenCalled();
    expect(gather).toHaveBeenCalled();
    expect(supabase.row.metadata.campaign_research.product_skipped).toEqual([linkGap]);
    // Their "go ahead" was for the product details, not for questions research has yet to ask.
    expect(supabase.row.metadata.campaign_research.continued_without_at).toBeNull();
  });

  it("keeps asking when an answer leaves something missing", async () => {
    const supabase = fakeSupabase({ campaign_product_check: { product_id: "p1", intake: { daily_budget_cents: 5000, goal: "more sales" }, gaps: [{ id: "price", label: "Product price" }, { id: "margin", label: "Profit margin" }], continued_without_at: null } });
    const gather = gathered();
    const out = await advanceCampaignFlow(args(supabase, { transcript: t("margin is 60%"), extract: async () => ({ margin_pct: 60 }), gather, loadProduct: async () => ({ ...COMPLETE, price_cents: null }), saveFacts: async () => ({ saved: ["margin_percent"] }) }));
    expect(gather).not.toHaveBeenCalled();
    expect(out.closedGaps).toEqual(["Profit margin"]);
    expect(out.productCheck.gaps.map((g) => g.id)).toEqual(["price"]);
  });
});

// Where a lead campaign's leads go is its own step after research, before the other questions.
describe("the where-leads-go step", () => {
  const sections = (url) => ({ product: { found: true }, page: { url }, economics: { leads_likely: true } });
  const asked = (url) => fakeSupabase({ campaign_research: { product_id: "p1", intake: { daily_budget_cents: 5000, goal: "more free trial signups" }, sections: sections(url), gaps: [{ id: "customer_lifetime", label: "How long a subscriber stays" }], continued_without_at: null } });
  const reads = (url) => vi.fn(async () => ({ sections: sections(url), gaps: [{ id: "customer_lifetime", label: "How long a subscriber stays" }], blindTo: [], cacheUpdates: {}, progressRows: [] }));

  it("settles on a tap and names it, leaving the other questions open", async () => {
    const supabase = asked("https://blot.dev");
    const out = await advanceCampaignFlow(args(supabase, { transcript: t("Use an Instant Form"), extract: async () => ({ lead_destination: "INSTANT_FORM" }), gather: reads("https://blot.dev") }));
    expect(out.intake.lead_destination).toBe("INSTANT_FORM");
    expect(out.closedGaps).toEqual(["Where leads go"]);
    expect(out.research.continued_without_at).toBeNull();
    expect(out.research.gaps.map((g) => g.id)).toEqual(["customer_lifetime"]);
  });

  /**
   * Live 2026-09-16 (be38f23f, 6e93dbec, 9fbb7d44): this step has no Continue, so a go-ahead
   * here is typed. Answered with the questions, the model wrote an unrecordable plan three
   * times. It goes ahead on them too, and the strategy asks them instead.
   */
  it("going ahead here goes ahead on the questions too, and says the strategy has to ask them", async () => {
    const supabase = asked("https://blot.dev");
    const out = await advanceCampaignFlow(args(supabase, { transcript: t(CONTINUE_WITHOUT_TEXT), extract: vi.fn(), gather: reads("https://blot.dev") }));
    expect(out.research.destination_waived_at).toBeTruthy();
    expect(out.research.continued_without_at).toBeTruthy();
    expect(out.research.questions_unasked).toBe(true);
    expect(out.wentAheadOn).toBe("destination");
  });

  // Asked with no website link, adding the link is the answer: leads go to it.
  it("takes a link added after the question as sending leads to the website", async () => {
    const supabase = asked(null);
    const out = await advanceCampaignFlow(args(supabase, { transcript: t("added it"), extract: async () => ({}), gather: reads("https://blot.dev") }));
    expect(out.intake.lead_destination).toBe("WEBSITE");
    expect(out.closedGaps).toEqual(["Where leads go"]);
  });

  it("doesn't take \"done\" here as going ahead without the questions after it", async () => {
    const supabase = asked(null);
    const out = await advanceCampaignFlow(args(supabase, { transcript: t("done"), extract: async () => ({}), gather: reads(null) }));
    expect(out.research.continued_without_at).toBeNull();
  });
});

describe("closing a gap in the answer", () => {
  it("saves a margin the owner typed before reading again, and names what closed", async () => {
    const supabase = fakeSupabase({ campaign_research: { product_id: "p1", intake: { daily_budget_cents: 30000, goal: "x" }, gaps: [{ id: "margin", label: "Profit margin" }] } });
    const saveFacts = vi.fn(async () => ({ saved: ["margin_percent"] }));
    const out = await advanceCampaignFlow(args(supabase, { transcript: t("margin is about 60%"), extract: async () => ({ margin_pct: 60 }), gather: gathered([]), saveFacts }));
    expect(saveFacts).toHaveBeenCalledWith(expect.objectContaining({ productId: "p1", verified: { margin_pct: 60 } }));
    expect(out.closedGaps).toEqual(["Profit margin"]);
  });

  const asked = () => fakeSupabase({ campaign_research: { product_id: "p1", intake: { daily_budget_cents: 30000, goal: "x" }, gaps: [{ id: "lead_value" }, { id: "customer_lifetime" }] } });

  it("saves an answer sent with 'skip the rest', re-reads, then goes ahead", async () => {
    const supabase = asked();
    const saveFacts = vi.fn(async () => ({ saved: [] }));
    const gather = gathered([{ id: "customer_lifetime" }]);
    await advanceCampaignFlow(args(supabase, { transcript: t("1 in 10, skip the rest"), extract: async () => ({ close_rate_pct: 10, continue_without: true }), gather, saveFacts }));
    expect(saveFacts).toHaveBeenCalled();
    expect(gather).toHaveBeenCalled();
    expect(supabase.row.metadata.campaign_research.intake.close_rate_pct).toBe(10);
    expect(supabase.row.metadata.campaign_research.continued_without_at).toBeTruthy();
  });

  it("takes 'done' as done fixing: re-reads, then goes ahead with what's left", async () => {
    const supabase = asked();
    const gather = gathered([{ id: "customer_lifetime" }]);
    await advanceCampaignFlow(args(supabase, { transcript: t("done"), extract: async () => ({}), gather, saveFacts: async () => ({ saved: [] }) }));
    expect(gather).toHaveBeenCalled();
    expect(supabase.row.metadata.campaign_research.continued_without_at).toBeTruthy();
  });

  /** Live 2026-09-14 (a474751b): "my LTV is about 3 months" after going ahead was never saved, and Blot did the math in prose. */
  it("saves an answer to a skipped question once the strategy is up, and reads again so the revision prices it", async () => {
    const strategy = { version: 2, product_id: "p1", current: 1, versions: [{ n: 1, strategy: { ads: [{ creative_source: "generate" }] } }], agreed_at: null, agreed_version: null };
    const skipped = () => fakeSupabase({
      campaign_research: { product_id: "p1", intake: { daily_budget_cents: 5000, goal: "trial signups" }, continued_without_at: "t", gaps: [{ id: "customer_lifetime", label: "How long a subscriber stays", fix: { kind: "ask" } }] },
      campaign_strategy: { ...strategy },
    });
    const proposed = [{ role: "assistant", content: "That's the plan.\n\n[Approve and draft the ad images](/action/go)" }];

    const supabase = skipped();
    const saveFacts = vi.fn(async () => ({ saved: ["ltv_cents"] }));
    const gather = gathered([]);
    const out = await advanceCampaignFlow(args(supabase, { transcript: [...proposed, { role: "user", content: "my LTV is about 3 months" }], extract: async () => ({ subscriber_months: 3 }), gather, saveFacts }));
    expect(saveFacts).toHaveBeenCalledWith(expect.objectContaining({ verified: { subscriber_months: 3 } }));
    expect(gather).toHaveBeenCalled();
    expect(out.closedGaps).toEqual(["How long a subscriber stays"]);

    const nothingNew = skipped();
    const quiet = gathered([]);
    await advanceCampaignFlow(args(nothingNew, { transcript: [...proposed, { role: "user", content: "why 14 days?" }], extract: async () => ({}), gather: quiet, saveFacts: async () => ({ saved: [] }) }));
    expect(quiet).not.toHaveBeenCalled();

    const tapped = skipped();
    const extract = vi.fn();
    await advanceCampaignFlow(args(tapped, { transcript: [...proposed, { role: "user", content: "Approve and draft the ad images" }], extract }));
    expect(extract).not.toHaveBeenCalled();
    expect(tapped.row.metadata.campaign_strategy.agreed_version).toBe(1);
  });

  it("still asks about a gap the re-read just found", async () => {
    const supabase = asked();
    await advanceCampaignFlow(args(supabase, { transcript: t("done"), extract: async () => ({}), gather: gathered([{ id: "margin" }]), saveFacts: async () => ({ saved: [] }) }));
    expect(supabase.row.metadata.campaign_research.continued_without_at).toBeNull();
  });

  it("patches only what was asked", () => {
    const gaps = [{ id: "margin" }];
    expect(productPatch({ gaps, verified: { unit_cost_cents: 1500, product_type: "service" }, priceCents: 5900 })).toEqual({ margin_percent: 75, cost_cents: 1500 });
    expect(productPatch({ gaps: [], verified: { margin_pct: 60 }, priceCents: 5900 })).toEqual({});
  });

  it("saves a subscriber's lifetime from months at the price or the total they named", () => {
    const gaps = [{ id: "customer_lifetime" }];
    expect(economicsPatch({ gaps, verified: { subscriber_months: 8 }, priceCents: 5900 })).toEqual({ ltv_cents: 47200 });
    expect(economicsPatch({ gaps, verified: { lifetime_value_cents: 60000, subscriber_months: 8 }, priceCents: 5900 })).toEqual({ ltv_cents: 60000 });
    expect(economicsPatch({ gaps: [{ id: "product_type" }], verified: { product_type: "subscription", subscriber_months: 6 }, priceCents: 5900 })).toEqual({ ltv_cents: 35400 });
    expect(economicsPatch({ gaps: [{ id: "margin" }], verified: { subscriber_months: 8 }, priceCents: 5900 })).toEqual({});
    expect(economicsPatch({ gaps, verified: { lifetime_value_cents: 4000 }, priceCents: 5900 })).toEqual({});
    expect(economicsPatch({ gaps, verified: { lifetime_value_cents: 300, subscriber_months: 3 }, priceCents: 5900 })).toEqual({ ltv_cents: 17700 });
  });
});

describe("mergeIntake", () => {
  it("lets a new budget replace the old one and keeps what this turn didn't mention", () => {
    const saved = { daily_budget_cents: 30000, goal: "trial signups", objective: null };
    expect(mergeIntake(saved, { daily_budget_cents: 50000 })).toMatchObject({ daily_budget_cents: 50000, goal: "trial signups" });
    expect(mergeIntake(saved, { objective_named: "LEADS" })).toMatchObject({ daily_budget_cents: 30000, objective: "LEADS" });
  });
});
