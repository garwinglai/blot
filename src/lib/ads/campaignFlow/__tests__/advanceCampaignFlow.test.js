import { describe, it, expect, vi } from "vitest";
import { advanceCampaignFlow, ownerWentAhead } from "../advanceCampaignFlow";
import { mergeIntake, CONTINUE_WITHOUT_TEXT } from "../research/researchRecord";
import { productPatch, economicsPatch } from "../research/saveProductFacts";
import { NO_CREATIVES_TEXT, SKIP_CREATIVES_TEXT } from "../creatives/creativesRecord";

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

  /**
   * ⚠️ ANOTHER STEP'S TAB IS ANOTHER STEP'S QUESTION. `GO_AHEAD` matches the bare word
   * "continue", and the offer step's own way out reads "Continue without an offer" — four
   * words, one of them "continue". So tapping it also told the research step the owner had
   * gone ahead without questions it had not asked yet.
   *
   * Measured 2026-09-23, three accounts in one harness run: the owner tapped the offer tab
   * and `lead_value` — how many leads become paying customers, the number the whole plan is
   * priced against — was marked "gone ahead without" twelve seconds later, having never
   * been put to them. `questions_unasked` stayed false, so even the net that exists to say
   * "these were never asked, ask them now" believed they had been.
   */
  it("does not read another step's tab as going ahead on this one", () => {
    const after = (blot, owner) => [{ role: "assistant", content: blot }, { role: "user", content: owner }];
    const tab = (text) => `[${text}](/action/say?text=${encodeURIComponent(text)})`;

    const offerAsk = `Is there an offer running with this campaign?\n\n${tab("Continue without an offer")}`;
    expect(ownerWentAhead(after(offerAsk, "Continue without an offer"))).toBe(false);

    const assetsAsk = `Do you have any ad images?\n\n${tab("Generate for me, I have no images to share")}`;
    expect(ownerWentAhead(after(assetsAsk, "Generate for me, I have no images to share"))).toBe(false);

    /**
     * ⚠️ AND THE PRODUCT STEP WRITES ITS OWN. With one detail left it offers "Continue
     * without a website link" rather than "Continue without these" — which begins exactly
     * like the offer tab and means the opposite of it. Excluding by shape would have
     * broken this; the other steps are excluded by their own constants instead.
     */
    const linkAsk = `The one thing still missing is the product website link.\n\n${tab("Continue without a website link")}`;
    expect(ownerWentAhead(after(linkAsk, "Continue without a website link"))).toBe(true);

    // Its own tab still works, in their words or by the button.
    const gapsAsk = `How many become paying customers?\n\n${tab(CONTINUE_WITHOUT_TEXT)}`;
    expect(ownerWentAhead(after(gapsAsk, CONTINUE_WITHOUT_TEXT))).toBe(true);
    expect(ownerWentAhead(after(gapsAsk, "just continue"))).toBe(true);

    /**
     * ⚠️ AND A MESSAGE OFFERING NO TAB IS STILL THIS STEP'S TO READ. Requiring the button
     * would make "go ahead" inert whenever the tab failed to render, and a step that only
     * accepts its own button is a step that can ask forever.
     */
    expect(ownerWentAhead(after("Anything else?", "go ahead"))).toBe(true);
  });

  /**
   * ⚠️⚠️ THE 2026-09-23 FIX HELD ONLY WHILE THE TAB RENDERED, and it does not always.
   *
   * That fix reads the tabs off the PREVIOUS message. "Reply without the tab it needed" is
   * a graded failure of its own, and when it happens the owner types the words anyway —
   * then `tabs` is empty, `if (tabs.length && !ourTab)` goes inert, and GO_AHEAD matches
   * the bare "continue" inside "continue without an offer". Straight back to the original.
   *
   * Measured 2026-09-25, harness run 8a44a9e7: the offer message lost its tab, the owner
   * typed "Continue without an offer", and BOTH open gaps came back `asked_at: null` with
   * `continued_without_at` set. The plan was priced with no customer lifetime and no lead
   * value, neither ever put to them — the numbers this flow is forbidden from guessing.
   */
  it("does not read another step's words as going ahead, even with no tab on screen", () => {
    const after = (blot, owner) => [{ role: "assistant", content: blot }, { role: "user", content: owner }];

    // The exact shape that shipped the bug: the step asked, the tab never rendered.
    expect(ownerWentAhead(after("Is there an offer running with this campaign?", "Continue without an offer"))).toBe(false);
    expect(ownerWentAhead(after("Do you have any ad images?", "Generate for me, I have no images to share"))).toBe(false);
    expect(ownerWentAhead(after("Do you have any ad images?", "Generate all of them for me instead"))).toBe(false);

    /**
     * ⚠️ AND THE WAVE-THROUGH STILL WORKS WITHOUT A BUTTON, which is the half this must
     * not break: a step that only accepts its own tab is a step that can ask forever. Only
     * the NAMED constants of other steps are excluded, never anything that merely looks
     * like them — "Continue without a website link" is the product step's and does mean
     * this one.
     */
    expect(ownerWentAhead(after("Anything else?", "go ahead"))).toBe(true);
    expect(ownerWentAhead(after("Anything else?", "continue"))).toBe(true);
    expect(ownerWentAhead(after("The one thing missing is the website link.", "Continue without a website link"))).toBe(true);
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

  /**
   * The research read is seconds of Meta reads and a pricing call. A message in the gaps step
   * that carries no new fact ("what does LTV mean?") used to pay for it before Blot could answer.
   */
  describe("re-reading research during the questions", () => {
    const openGaps = () => fakeSupabase({ campaign_research: {
      product_id: "p1", intake: mergeIntake(null, { daily_budget_cents: 30000, goal: "trial signups" }, { currency: "USD" }), gaps: [{ id: "customer_lifetime" }],
    } });

    it("skips it for a question that changes nothing", async () => {
      const gather = gathered();
      const out = await advanceCampaignFlow(args(openGaps(), { transcript: t("what does LTV mean?"), extract: async () => ({}), gather }));
      expect(gather).not.toHaveBeenCalled();
      expect(out.gathered).toBe(false);
    });

    it("runs it when the owner says they fixed something outside the chat", async () => {
      const gather = gathered();
      await advanceCampaignFlow(args(openGaps(), { transcript: t("I added the link to the product"), extract: async () => ({}), gather }));
      expect(gather).toHaveBeenCalled();
    });

    it("runs it when a number moved", async () => {
      const gather = gathered();
      await advanceCampaignFlow(args(openGaps(), { transcript: t("make it $500 a day"), extract: async () => ({ daily_budget_cents: 50000 }), gather }));
      expect(gather).toHaveBeenCalled();
    });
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

/**
 * The assets step: what the owner already has, and what each piece is FOR.
 *
 * ⚠️ IT CLOSES HERE AND NOT IN A TOOL, and that is the whole reason this block exists. The
 * phase and the tool set are both fixed at the top of a turn, so a tool closing the step
 * runs too late for that turn to do anything with the answer. Live 2026-09-21, when it was
 * a tool: the owner answered "run as is", the record saved correctly, and Blot replied
 * "Writing those now." and wrote nothing — because the turn that recorded the answer had
 * no way left to write ads.
 */
describe("the assets step closes on the owner's own words", () => {
  const closed = { campaign_research: { product_id: "p1", intake: { daily_budget_cents: 5000, goal: "signups" }, gaps: [], sections: { creatives: { shared: [{ asset_id: "a1", kind: "finished_ad" }] } } } };
  const answered = (images) => vi.fn(async () => images);

  it("records the answer on the same turn it is given", async () => {
    const supabase = fakeSupabase({ ...closed });
    const extractUses = answered([{ asset_id: "a1", use: "run_as_is", note: "run as is" }]);
    const out = await advanceCampaignFlow(args(supabase, { transcript: t("run as is"), extract: async () => ({}), gather: gathered(), extractUses }));

    expect(extractUses).toHaveBeenCalled();
    expect(supabase.row.metadata.campaign_creatives).toMatchObject({ product_id: "p1", images: [{ asset_id: "a1", use: "run_as_is" }] });
    // Returned through the shared reader, so the turn that follows resolves to the ads.
    expect(out.creatives.at).toBeTruthy();
  });

  /**
   * ⚠️ null AND [] ARE DIFFERENT AND COLLAPSING THEM BREAKS THE STEP. [] is "I have
   * nothing", which closes it; null is "not answered", which leaves it open so they get
   * asked. A step that reads silence as an answer builds a campaign on it.
   */
  it("tells having nothing apart from not having answered", async () => {
    const empty = fakeSupabase({ ...closed });
    await advanceCampaignFlow(args(empty, { transcript: t("nope, nothing"), extract: async () => ({}), gather: gathered(), extractUses: answered([]) }));
    expect(empty.row.metadata.campaign_creatives.images).toEqual([]);

    const silent = fakeSupabase({ ...closed });
    await advanceCampaignFlow(args(silent, { transcript: t("what do you mean?"), extract: async () => ({}), gather: gathered(), extractUses: answered(null) }));
    expect(silent.row.metadata.campaign_creatives).toBeUndefined();
  });

  // Once a set of ads exists the question is moot, and a conversation that was mid-flight
  // when this step shipped must not walk backwards into it.
  it("stays out of the way once ads are written", async () => {
    const supabase = fakeSupabase({ ...closed, campaign_angles: { version: 1, product_id: "p1", current: 1, versions: [{ n: 1, ads: [{ angle: "A" }] }] } });
    const extractUses = answered([{ asset_id: "a1", use: "run_as_is", note: "x" }]);
    await advanceCampaignFlow(args(supabase, { transcript: t("looks good"), extract: async () => ({}), gather: gathered(), extractUses }));
    expect(extractUses).not.toHaveBeenCalled();
  });

  /**
   * ⚠️ THE BUTTON IS MATCHED, NOT INTERPRETED. Everything else here closes on a fast
   * model reading the reply, which is right for an answer written in their own words and
   * wrong for a tap: a button whose effect depends on a model read is a button that can
   * silently fail and ask again. That is the loop the intake step already paid for.
   */
  it.each([NO_CREATIVES_TEXT, SKIP_CREATIVES_TEXT])("closes on the button without a model call: %s", async (text) => {
    const supabase = fakeSupabase({ ...closed });
    const extractUses = answered(null);
    await advanceCampaignFlow(args(supabase, { transcript: t(text), extract: async () => ({}), gather: gathered(), extractUses }));

    expect(extractUses).not.toHaveBeenCalled();
    // [] is the real answer "use none of mine" — it CLOSES the step, so nobody asks again.
    expect(supabase.row.metadata.campaign_creatives.images).toEqual([]);
    expect(supabase.row.metadata.campaign_creatives.at).toBeTruthy();
  });

  /**
   * ⚠️ A PICTURE SHARED AFTER RESEARCH RAN IS STILL A PICTURE. This is the live failure,
   * conversation fea78ec6 on 2026-09-21: research gathered at 19:57 with nothing shared,
   * the owner dropped an ad in at 20:10, said "use it as reference" at 20:11 — and the
   * step read the 19:57 snapshot, found no picture by that id, dropped the choice and
   * never closed. With the step still open the turn had NO step tools, so Blot wrote the
   * ads as prose: no angles record, no grouping, no image prompts, and primary text at
   * 261 and 279 characters against a 125-character cut, because the tool that measures
   * them never ran.
   */
  it("sees a picture shared after research ran, and closes on it", async () => {
    const stale = { campaign_research: { product_id: "p1", intake: { daily_budget_cents: 5000, goal: "signups" }, gaps: [], sections: { creatives: { shared: [], references: [], finished_ads: 0 } } } };
    const supabase = fakeSupabase(stale);
    // The live catalog, in the shape the vision read hands back. Research would build the
    // same section from it — this is the input research itself is given.
    const sharedImages = [{ asset_id: "late", image_kind: "finished_ad", depicts: "a chat window", leads_with: "no re-briefing" }];
    const extractUses = vi.fn(async ({ shared }) => (shared.some((c) => c.asset_id === "late")
      ? [{ asset_id: "late", use: "inspiration", note: "use it as reference" }]
      : null));

    await advanceCampaignFlow(args(supabase, {
      transcript: t("use it as reference"), extract: async () => ({}), gather: gathered(),
      extractUses, gatherArgs: { sharedImages, referenceUrls: [] },
    }));

    // The step closed on the late picture...
    expect(supabase.row.metadata.campaign_creatives.images).toEqual([{ asset_id: "late", use: "inspiration", note: "use it as reference" }]);
    // ...and the record the ADS step reads to say what that picture SHOWS caught up too,
    // so the turn that writes the ads is not told the owner shared nothing.
    expect(supabase.row.metadata.campaign_research.sections.creatives.shared)
      .toEqual([{ asset_id: "late", kind: "finished_ad", shows: "a chat window", argues: "no re-briefing" }]);
  });

  // Nothing new means no write: the common turn costs one in-memory comparison.
  it("leaves the record alone when nothing new has been shared", async () => {
    const known = { campaign_research: { product_id: "p1", intake: { daily_budget_cents: 5000, goal: "signups" }, gaps: [], sections: { creatives: { shared: [{ asset_id: "a1", kind: "photo", shows: null, argues: null }], references: [], finished_ads: 0 } } } };
    const supabase = fakeSupabase(known);
    const gathered_at = supabase.row.metadata.campaign_research.gathered_at;
    await advanceCampaignFlow(args(supabase, {
      transcript: t("what do you mean?"), extract: async () => ({}), gather: gathered(),
      extractUses: answered(null), gatherArgs: { sharedImages: [{ asset_id: "a1" }], referenceUrls: [] },
    }));
    expect(supabase.row.metadata.campaign_research.sections.creatives.shared).toHaveLength(1);
    expect(supabase.row.metadata.campaign_research.gathered_at).toBe(gathered_at);
  });

  // Their own words still go to the read: only the exact button text short-circuits.
  it("sends anything else to the read, however close it sounds", async () => {
    const supabase = fakeSupabase({ ...closed });
    const extractUses = answered([]);
    await advanceCampaignFlow(args(supabase, { transcript: t("generate for me"), extract: async () => ({}), gather: gathered(), extractUses }));
    expect(extractUses).toHaveBeenCalled();
  });

  // A failed read must cost the answer, never the turn.
  it("leaves the step open when the read fails", async () => {
    const supabase = fakeSupabase({ ...closed });
    const out = await advanceCampaignFlow(args(supabase, { transcript: t("run as is"), extract: async () => ({}), gather: gathered(), extractUses: async () => { throw new Error("boom"); } }));
    expect(supabase.row.metadata.campaign_creatives).toBeUndefined();
    expect(out.research).toBeTruthy();
  });
});

/**
 * ⚠️ A STEP GATED ON A READ CAN LOOP, AND THE LOOP HAS TO BE VISIBLE. Live 2026-09-21: the
 * intake read could not be verified, so nothing was recorded and the step re-asked on
 * every turn — three turns, no error anywhere, the owner watching Blot ask the same thing
 * in different words. Loosening the read fixed that case; only saying so bounds the next.
 */
describe("an answer that could not be read", () => {
  it("says so once it has already asked, so the brief stops repeating itself", () => {
    const supabase = fakeSupabase();
    const unreadable = async () => ({});
    const first = advanceCampaignFlow(args(supabase, { transcript: [{ role: "user", content: "make me a campaign" }], extract: unreadable, gather: gathered() }));
    const again = advanceCampaignFlow(args(supabase, { transcript: t("signsup"), extract: unreadable, gather: gathered() }));
    return Promise.all([first, again]).then(([opening, second]) => {
      // The opening turn has asked nothing yet, so there is nothing to have missed.
      expect(opening.intakeUnread).toBeFalsy();
      expect(second.intakeUnread).toBe(true);
    });
  });

  it("says nothing of the kind once the intake reads", async () => {
    const supabase = fakeSupabase();
    const out = await advanceCampaignFlow(args(supabase, {
      transcript: t("$300/day, trial signups"),
      extract: async () => ({ daily_budget_cents: 30000, goal: "trial signups" }),
      gather: gathered([{ id: "meta_connection" }]),
    }));
    expect(out.intakeUnread).toBeFalsy();
    expect(out.gathered).toBe(true);
  });
});

/**
 * The review step: the draft is built, and the owner comes back with something.
 *
 * ⚠️ THE TWO GATES ARE THE TESTS THAT MATTER, because every review turn comes through here. A
 * question must cost nothing, and a fact must be saved and re-priced.
 */
describe("the owner comes back after the draft is built", () => {
  const built = (gaps = []) => fakeSupabase({
    campaign_research: { product_id: "p1", intake: { daily_budget_cents: 5000, goal: "trial signups", close_rate_pct: 10 }, gaps },
    campaign_strategy: { version: 2, product_id: "p1", current: 1, versions: [{ n: 1 }] },
  });
  const review = (supabase, over) => advanceCampaignFlow(args(supabase, { phase: "review", ...over }));
  const after = (text) => [{ role: "assistant", content: "The draft is built." }, { role: "user", content: text }];

  it("reads a number the plan is priced on, saves it, and reads again", async () => {
    const supabase = built();
    const gather = gathered([]);
    const out = await review(supabase, {
      transcript: after("turns out about a third of my leads close, not a tenth"),
      extract: async () => ({ close_rate_pct: 33 }),
      gather,
      saveFacts: async () => ({ saved: [] }),
    });
    expect(gather).toHaveBeenCalled();
    expect(out.intake.close_rate_pct).toBe(33);
    expect(out.moved).toEqual([
      expect.objectContaining({ field: "close_rate_pct", from: 10, to: 33 }),
    ]);
    // Saved, not just reported: the next turn's strategy prices on it.
    expect(supabase.row.metadata.campaign_research.intake.close_rate_pct).toBe(33);
  });

  it("costs nothing on a question about the plan", async () => {
    const extract = vi.fn();
    const gather = gathered([]);
    const out = await review(built(), { transcript: after("why did you pick 3 ad sets?"), extract, gather });
    expect(extract).not.toHaveBeenCalled();
    expect(gather).not.toHaveBeenCalled();
    expect(out.gathered).toBe(false);
  });

  /**
   * ⚠️ A DIGIT IS NOT A FACT. "change ad 2's hook" carries a number on a turn that is asking for
   * creative work, and running the intake read on it would spend a model call per message.
   */
  it("does not read a digit that is only pointing at an ad", async () => {
    const extract = vi.fn();
    await review(built(), { transcript: after("rewrite ad 2's hook"), extract, gather: gathered([]) });
    expect(extract).not.toHaveBeenCalled();
  });

  it("flags a fix they claim even when it carries no number", async () => {
    const gather = gathered([]);
    const out = await review(built(), {
      transcript: after("I rebuilt the landing page"),
      extract: async () => ({}),
      gather,
      saveFacts: async () => ({ saved: [] }),
    });
    expect(out.claimedAFix).toBe(true);
    // Nothing numeric moved, so the paid read never runs.
    expect(gather).not.toHaveBeenCalled();
  });

  /**
   * ⚠️ LIVE ON PLAN 314c9928, 2026-09-25, AND IT WAS SILENT. The owner answered the close rate; the
   * re-read that triggered came back with an EMPTY gap list; they then answered the retention
   * question and saveFacts had no `customer_lifetime` gap to attach it to, so it wrote nothing.
   * Blot read the months off the transcript, did the arithmetic right, and settled the item — the
   * reply was perfect and the durable record still held the old number.
   */
  it("saves a retention answer that arrives after the gap list has closed", async () => {
    const supabase = built([]);
    const saveFacts = vi.fn(async () => ({ saved: ["ltv_cents"] }));
    const gather = gathered([]);
    await review(supabase, {
      transcript: after("most subscribers stay about 9 months"),
      extract: async () => ({ subscriber_months: 9 }),
      gather,
      saveFacts,
    });
    expect(saveFacts).toHaveBeenCalledWith(expect.objectContaining({
      gaps: expect.arrayContaining([expect.objectContaining({ id: "customer_lifetime" })]),
    }));
    // It wrote, so the economics changed and the re-read has to run.
    expect(gather).toHaveBeenCalled();
  });

  // ⚠️ RETENTION ONLY. A margin nobody questioned must still not be writable by a loose read —
  // that goes through save_product_details, which asks for the owner's yes first.
  it("does not invent a gap for anything but retention", async () => {
    const saveFacts = vi.fn(async () => ({ saved: [] }));
    await review(built([]), {
      transcript: after("my margin is actually 40%"),
      extract: async () => ({ margin_pct: 40 }),
      gather: gathered([]),
      saveFacts,
    });
    expect(saveFacts).toHaveBeenCalledWith(expect.objectContaining({ gaps: [] }));
  });

  /**
   * A gap they went ahead without is still open on the record after the build, and answering it
   * now is the same work — that is the case this step grew out of.
   */
  it("still reads an answer to a question they went ahead without", async () => {
    const supabase = built([{ id: "customer_lifetime", label: "How long a subscriber stays", fix: { kind: "ask" } }]);
    supabase.row.metadata.campaign_research.continued_without_at = "t";
    const gather = gathered([]);
    const out = await review(supabase, {
      transcript: after("my customers stay about 8 months"),
      extract: async () => ({ subscriber_months: 8 }),
      gather,
      saveFacts: async () => ({ saved: ["ltv_cents"] }),
    });
    expect(gather).toHaveBeenCalled();
    expect(out.closedGaps).toEqual(["How long a subscriber stays"]);
  });
});
