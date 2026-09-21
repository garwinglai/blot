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
    const gather = gathered([{ id: "meta_connection" }]);
    const extract = async () => ({ daily_budget_cents: 30000, goal: "trial signups" });
    const out = await advanceCampaignFlow(args(supabase, { transcript: t("$300/day, trial signups"), extract, gather }));
    expect(out.gathered).toBe(true);
    expect(supabase.row.metadata.strategist_cache.past_meta_ad_sets).toBeTruthy();
    expect(supabase.row.metadata.campaign_research).toMatchObject({ product_id: "p1", intake: { daily_budget_cents: 30000, goal: "trial signups" }, gaps: [{ id: "meta_connection" }] });
  });

  it("marks the gaps waved through from the button without calling a model", async () => {
    const supabase = fakeSupabase({ campaign_research: { product_id: "p1", intake: { daily_budget_cents: 30000, goal: "x" }, gaps: [{ id: "meta_connection" }] } });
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

  /**
   * ⚠️ THERE IS NO AGREEMENT STEP LEFT. Writing the strategy and building it are one turn,
   * so nothing here waits on the owner's word and nothing records one. What they approve is
   * the launch, in the panel.
   */
  it("does not wait on the owner once a strategy is recorded", async () => {
    const strategy = { version: 2, product_id: "p1", current: 1, versions: [{ n: 1 }] };
    const supabase = fakeSupabase({ campaign_research: { product_id: "p1", gaps: [] }, campaign_strategy: { ...strategy } });
    const extract = vi.fn();
    const out = await advanceCampaignFlow(args(supabase, { transcript: [{ role: "assistant", content: "That's the plan." }, { role: "user", content: "Go" }], extract }));
    expect(extract).not.toHaveBeenCalled();
    expect(out.strategy).toMatchObject({ current: 1 });
    expect(out.strategy.agreed_at).toBeUndefined();
  });

  it("keeps a wave-through across a re-read that found nothing new", async () => {
    const supabase = fakeSupabase({ campaign_research: { product_id: "p1", intake: { daily_budget_cents: 30000, goal: "x" }, gaps: [{ id: "ad_account_choice" }, { id: "voice" }] } });
    await advanceCampaignFlow(args(supabase, { transcript: t("I added the voice"), extract: async () => ({}), gather: gathered([{ id: "ad_account_choice" }]) }));
    expect(supabase.row.metadata.campaign_research.continued_without_at).toBeNull();
    supabase.row.metadata.campaign_research.continued_without_at = "t";
    const { persistResearch } = await import("../research/researchRecord");
    await persistResearch({ ...args(supabase), intake: {}, sections: {}, gaps: [{ id: "ad_account_choice" }] });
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

/**
 * Where a lead campaign's leads go, settled by the research read rather than by a step of
 * its own. The owner is never asked, so the only thing that can move it off the derivation
 * is their own words.
 */
describe("where leads go", () => {
  const sections = (url) => ({ product: { found: true }, page: { url }, economics: { leads_likely: true } });
  const open = (url) => fakeSupabase({ campaign_research: { product_id: "p1", intake: { daily_budget_cents: 5000, goal: "more free trial signups" }, sections: sections(url), gaps: [{ id: "meta_connection", label: "Meta ad account" }], continued_without_at: null } });
  const reads = (url) => vi.fn(async () => ({ sections: sections(url), gaps: [{ id: "meta_connection", label: "Meta ad account" }], blindTo: [], cacheUpdates: {}, progressRows: [] }));

  it("sends leads to the website the product already has", async () => {
    const supabase = open("https://blot.dev");
    const out = await advanceCampaignFlow(args(supabase, { transcript: t("connected it"), extract: async () => ({}), gather: reads("https://blot.dev") }));
    expect(out.intake.lead_destination).toBe("WEBSITE");
    expect(supabase.row.metadata.campaign_research.intake.lead_destination).toBe("WEBSITE");
  });

  it("runs an Instant Form when the product has no link", async () => {
    const supabase = open(null);
    const out = await advanceCampaignFlow(args(supabase, { transcript: t("connected it"), extract: async () => ({}), gather: reads(null) }));
    expect(out.intake.lead_destination).toBe("INSTANT_FORM");
  });

  // Adding the link between reads moves it, because the derivation runs on every read.
  it("moves to the website when the link appears", async () => {
    const supabase = open(null);
    const out = await advanceCampaignFlow(args(supabase, { transcript: t("added it"), extract: async () => ({}), gather: reads("https://blot.dev") }));
    expect(out.intake.lead_destination).toBe("WEBSITE");
  });

  it("keeps what the owner said over what the product has", async () => {
    const supabase = open("https://blot.dev");
    const out = await advanceCampaignFlow(args(supabase, { transcript: t("just use a lead form"), extract: async () => ({ lead_destination: "INSTANT_FORM" }), gather: reads("https://blot.dev") }));
    expect(out.intake.lead_destination).toBe("INSTANT_FORM");
  });
});

describe("closing a gap in the answer", () => {
  it("saves a margin the owner typed before reading again, and names what closed", async () => {
    const supabase = fakeSupabase({ campaign_research: { product_id: "p1", intake: { daily_budget_cents: 30000, goal: "x" }, gaps: [{ id: "meta_connection", label: "Meta ad account" }, { id: "margin", label: "Profit margin" }] } });
    const saveFacts = vi.fn(async () => ({ saved: ["margin_percent"] }));
    const out = await advanceCampaignFlow(args(supabase, { transcript: t("connected it, margin is about 60%"), extract: async () => ({ margin_pct: 60 }), gather: gathered([]), saveFacts }));
    expect(saveFacts).toHaveBeenCalledWith(expect.objectContaining({ productId: "p1", verified: { margin_pct: 60 } }));
    expect(out.closedGaps).toEqual(["Meta ad account", "Profit margin"]);
  });

  // One blocking gap holds the step open; the rest ride along and are answered with it.
  const asked = () => fakeSupabase({ campaign_research: { product_id: "p1", intake: { daily_budget_cents: 30000, goal: "x" }, gaps: [{ id: "meta_connection" }, { id: "lead_value" }, { id: "customer_lifetime" }] } });

  it("saves an answer sent with 'skip the rest', re-reads, then goes ahead", async () => {
    const supabase = asked();
    const saveFacts = vi.fn(async () => ({ saved: [] }));
    const gather = gathered([{ id: "meta_connection" }]);
    await advanceCampaignFlow(args(supabase, { transcript: t("1 in 10, skip the rest"), extract: async () => ({ close_rate_pct: 10, continue_without: true }), gather, saveFacts }));
    expect(saveFacts).toHaveBeenCalled();
    expect(gather).toHaveBeenCalled();
    expect(supabase.row.metadata.campaign_research.intake.close_rate_pct).toBe(10);
    expect(supabase.row.metadata.campaign_research.continued_without_at).toBeTruthy();
  });

  it("takes 'done' as done fixing: re-reads, then goes ahead with what's left", async () => {
    const supabase = asked();
    const gather = gathered([{ id: "meta_connection" }]);
    await advanceCampaignFlow(args(supabase, { transcript: t("done"), extract: async () => ({}), gather, saveFacts: async () => ({ saved: [] }) }));
    expect(gather).toHaveBeenCalled();
    expect(supabase.row.metadata.campaign_research.continued_without_at).toBeTruthy();
  });

  /**
   * Live 2026-09-14 (a474751b): "my LTV is about 3 months" after going ahead was never saved,
   * and Blot did the math in prose. The window is narrower now — the build follows the go-ahead
   * in the same turn — but a build that stopped before recording anything still lands here, and
   * a number typed then must be priced in rather than talked about.
   */
  it("saves an answer to a skipped question before the strategy is written, and reads again", async () => {
    const skipped = () => fakeSupabase({
      campaign_research: { product_id: "p1", intake: { daily_budget_cents: 5000, goal: "trial signups" }, continued_without_at: "t", gaps: [{ id: "customer_lifetime", label: "How long a subscriber stays", fix: { kind: "ask" } }] },
    });
    const said = (text) => [{ role: "assistant", content: "Building it now." }, { role: "user", content: text }];

    const supabase = skipped();
    const saveFacts = vi.fn(async () => ({ saved: ["ltv_cents"] }));
    const gather = gathered([]);
    const out = await advanceCampaignFlow(args(supabase, { transcript: said("my LTV is about 3 months"), extract: async () => ({ subscriber_months: 3 }), gather, saveFacts }));
    expect(saveFacts).toHaveBeenCalledWith(expect.objectContaining({ verified: { subscriber_months: 3 } }));
    expect(gather).toHaveBeenCalled();
    expect(out.closedGaps).toEqual(["How long a subscriber stays"]);

    const nothingNew = skipped();
    const quiet = gathered([]);
    await advanceCampaignFlow(args(nothingNew, { transcript: said("why 14 days?"), extract: async () => ({}), gather: quiet, saveFacts: async () => ({ saved: [] }) }));
    expect(quiet).not.toHaveBeenCalled();
  });

  // A resumed build turn has one job left. Re-reading research there would spend the
  // owner's wait on work whose answer is already recorded.
  it("reads nothing more once the strategy is on record", async () => {
    const supabase = fakeSupabase({
      campaign_research: { product_id: "p1", intake: { daily_budget_cents: 5000, goal: "trial signups" }, continued_without_at: "t", gaps: [{ id: "customer_lifetime", label: "How long a subscriber stays", fix: { kind: "ask" } }] },
      campaign_strategy: { version: 2, product_id: "p1", current: 1, versions: [{ n: 1 }] },
    });
    const gather = gathered([]);
    await advanceCampaignFlow(args(supabase, { transcript: t("my LTV is about 3 months"), extract: async () => ({ subscriber_months: 3 }), gather, saveFacts: async () => ({ saved: [] }) }));
    expect(gather).not.toHaveBeenCalled();
  });

  it("still asks about a gap the re-read just found", async () => {
    const supabase = asked();
    await advanceCampaignFlow(args(supabase, { transcript: t("done"), extract: async () => ({}), gather: gathered([{ id: "ad_account_choice" }]), saveFacts: async () => ({ saved: [] }) }));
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
