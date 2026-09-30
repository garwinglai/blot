import { describe, it, expect, vi } from "vitest";
import { advanceCampaignFlow, ownerWentAhead } from "../advanceCampaignFlow";
import { mergeIntake, CONTINUE_WITHOUT_TEXT, productMoved } from "../research/researchRecord";
import { buildProductSection } from "../research/productSection";
import { productPatch, economicsPatch } from "../research/saveProductFacts";
import { GENERATE_ALL_TEXT, CONFIRM_BUILD_TEXT } from "../images/imagesRecord";
import { FILL_REST_TEXT, KEEP_CURRENT_TEXT } from "../ownAds/ownAdsRecord";
import { USE_DISCOUNT_TEXT } from "../offer/offerRecord";
import { buildCreativesSection } from "../research/creativesSection";
import { BLOT_PICKS_CONCEPTS_TEXT } from "../concepts/conceptsRecord";
import { BLOT_PICKS_TEXT } from "../angles/anglePickRecord";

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
const args = (supabase, over = {}) => ({ supabase, userId: "u1", conversationId: "c1", conversation: { metadata: supabase.row.metadata }, productId: "p1", loadProduct: async () => COMPLETE, extractProvided: async () => [], ...over });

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

  /**
   * ⚠️ OWNER CALL 2026-09-30: A NUMBER SETTLED IN CHAT REACHES WHAT BLOT READS. Compared against
   * the live row, so a change made anywhere (the save tool, the panel, a sync) is seen.
   */
  describe("when the product changes after research read it", () => {
    const researchOn = (row) => ({ product_id: "p1", intake: { daily_budget_cents: 5000, goal: "signups", currency: "USD" }, gaps: [], gathered_at: "t", sections: { product: buildProductSection(row) } });

    it("sees a moved price or margin, and nothing else", () => {
      const research = researchOn(COMPLETE);
      expect(productMoved(research, COMPLETE)).toBe(false);
      expect(productMoved(research, { ...COMPLETE, title: "Renamed" })).toBe(false);
      expect(productMoved(research, { ...COMPLETE, price_cents: 7900 })).toBe(true);
      expect(productMoved(research, { ...COMPLETE, margin_percent: 60 })).toBe(true);
      expect(productMoved({ sections: {} }, COMPLETE)).toBe(false);
    });

    it("reads again on the next turn, and not while nothing moved", async () => {
      const moved = fakeSupabase({ campaign_research: researchOn(COMPLETE) });
      const gather = gathered();
      await advanceCampaignFlow(args(moved, { transcript: t("79 is right"), extract: async () => ({}), gather, loadProduct: async () => ({ ...COMPLETE, price_cents: 7900 }) }));
      expect(gather).toHaveBeenCalledTimes(1);
      const still = fakeSupabase({ campaign_research: researchOn(COMPLETE) });
      const quiet = gathered();
      await advanceCampaignFlow(args(still, { transcript: t("thanks"), extract: async () => ({}), gather: quiet }));
      expect(quiet).not.toHaveBeenCalled();
    });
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
   * ⚠️ "I DON'T KNOW" IS GOING AHEAD, AND THE MODEL READS IT, NOT A PHRASE LIST. Dogfood
   * 2026-09-29 (0b1be2a7): "not sure yet - first campaign." left the gaps open. What the read
   * reports is checked against their real words and then closes the step.
   */
  it("closes the gaps when the read says they do not know the number", async () => {
    const supabase = fakeSupabase({ campaign_research: { product_id: "p1", intake: { daily_budget_cents: 5000, goal: "signups" }, gaps: [{ id: "lead_value", fix: { kind: "ask" } }] } });
    const said = "not sure yet - first campaign.";
    const extract = vi.fn(async () => ({ continue_without: true }));
    const out = await advanceCampaignFlow(args(supabase, { transcript: t(said), extract, gather: async () => ({ sections: {}, gaps: [{ id: "lead_value", fix: { kind: "ask" } }], blindTo: [] }) }));
    expect(extract).toHaveBeenCalled();
    expect(out.research.continued_without_at).toBeTruthy();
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
 * The three picks close on the server, before the turn's prompt is built, so the turn that
 * receives an answer already runs on the next step. A tap is matched, never read; a reply
 * that is only ids needs no model either.
 */
describe("the choice steps close on the owner's own answer", () => {
  const research = (shared = []) => ({ product_id: "p1", intake: { daily_budget_cents: 5000, goal: "signups" }, gaps: [], sections: { creatives: { shared, references: [], finished_ads: 0 } } });
  const option = (label) => ({ label, argument: "a", buyer_reason: "b", angle_strategy: "pain", awareness: "problem_aware" });
  const menu = { version: 1, product_id: "p1", current: 1, versions: [{ n: 1, options: [option("One"), option("Two"), option("Three")] }], chosen_at: null, chosen_version: null, chosen: [] };
  const concept = (id, angleIndex) => ({ id, angle: angleIndex ? "Two" : "One", hook: `hook ${id}`, idea: "i", angle_index: angleIndex });
  const conceptsUp = { version: 1, product_id: "p1", current: 1, versions: [{ n: 1, concepts: [concept("1a", 0), concept("1b", 0), concept("2a", 1), concept("2b", 1)] }], chosen_at: null, chosen_version: null, chosen: [] };
  const chosen = { ...conceptsUp, chosen_at: "t", chosen_version: 1, chosen: [concept("1a", 0), concept("2a", 1)], chosen_by: "owner" };
  const asked = { version: 1, product_id: "p1", asked_at: "t", concept_ids: ["1a", "2a"], choices: [] };
  // The earlier-material read is a model call, so it is stubbed unless a test gives its own.
  const run = (supabase, text, over = {}) => advanceCampaignFlow(args(supabase, { transcript: t(text), extract: async () => ({}), gather: gathered(), extractProvided: async () => [], ...over }));

  it("takes the angle tab as the budget's count off the top of the menu", async () => {
    const supabase = fakeSupabase({ campaign_research: research(), campaign_angle_pick: menu });
    await run(supabase, BLOT_PICKS_TEXT);
    const pick = supabase.row.metadata.campaign_angle_pick;
    expect(pick.chosen_by).toBe("blot");
    expect(pick.chosen.map((o) => o.label)[0]).toBe("One");
  });

  /**
   * ⚠️ ONE PICK SETTLES BOTH. A menu that carries its concepts is answered once, by the tab or
   * by the picker's "Run …", and the angles are the ones the kept concepts argue.
   */
  const withLines = { ...menu, versions: [{ ...menu.versions[0], at: "2026-09-28T10:00:00Z" }] };
  const onMenu = { ...conceptsUp, versions: [{ ...conceptsUp.versions[0], at: "2026-09-28T10:00:01Z" }] };

  it("settles the angles and the concepts from the picker's reply", async () => {
    const supabase = fakeSupabase({ campaign_research: research(), campaign_angle_pick: withLines, campaign_concepts: onMenu });
    await run(supabase, "Run 1b and 2a");
    const meta = supabase.row.metadata;
    expect(meta.campaign_angle_pick.chosen.map((o) => o.label)).toEqual(["One", "Two"]);
    expect(meta.campaign_angle_pick.chosen_by).toBe("owner");
    expect(meta.campaign_concepts.chosen.map((c) => c.id)).toEqual(["1b", "2a"]);
  });

  it("settles both from the tab with Blot's own picks", async () => {
    const supabase = fakeSupabase({ campaign_research: research(), campaign_angle_pick: withLines, campaign_concepts: onMenu });
    await run(supabase, BLOT_PICKS_TEXT);
    const meta = supabase.row.metadata;
    expect(meta.campaign_concepts.chosen_by).toBe("blot");
    expect(meta.campaign_concepts.chosen[0].id).toBe("1a");
    expect(meta.campaign_angle_pick.chosen[0].label).toBe("One");
  });

  it("leaves a sentence at the menu to the model", async () => {
    const supabase = fakeSupabase({ campaign_research: research(), campaign_angle_pick: withLines, campaign_concepts: onMenu });
    await run(supabase, "can you make 1a funnier");
    expect(supabase.row.metadata.campaign_angle_pick.chosen).toEqual([]);
    expect(supabase.row.metadata.campaign_concepts.chosen).toEqual([]);
  });

  it("takes the concepts tab across every chosen angle, strongest first", async () => {
    const supabase = fakeSupabase({ campaign_research: research(), campaign_concepts: conceptsUp });
    await run(supabase, BLOT_PICKS_CONCEPTS_TEXT);
    const ids = supabase.row.metadata.campaign_concepts.chosen.map((c) => c.id);
    expect(ids.slice(0, 2)).toEqual(["1a", "2a"]);
    expect(supabase.row.metadata.campaign_concepts.chosen_by).toBe("blot");
  });

  it("records a reply that is only ids, and leaves a sentence to the model", async () => {
    const ids = fakeSupabase({ campaign_research: research(), campaign_concepts: conceptsUp });
    await run(ids, "1b and 2a");
    expect(ids.row.metadata.campaign_concepts.chosen.map((c) => c.id)).toEqual(["1b", "2a"]);

    const sentence = fakeSupabase({ campaign_research: research(), campaign_concepts: conceptsUp });
    await run(sentence, "1b, but make it funnier");
    expect(sentence.row.metadata.campaign_concepts.chosen).toEqual([]);
  });

  /**
   * ⚠️ OWNER CALL 2026-09-29: "GENERATE N ADS" IS A GO. The picks settle, every picture is
   * Blot's and confirmed, so the phase resolves straight to the build on this same turn.
   */
  it("takes Generate as the picks and every picture Blot's", async () => {
    const supabase = fakeSupabase({ campaign_research: research(), campaign_angle_pick: withLines, campaign_concepts: onMenu });
    await run(supabase, "Generate 1b and 2a");
    const meta = supabase.row.metadata;
    expect(meta.campaign_concepts.chosen.map((c) => c.id)).toEqual(["1b", "2a"]);
    expect(meta.campaign_images.choices.map((c) => c.source)).toEqual(["generate", "generate"]);
    expect(meta.campaign_images.confirmed_at).toBeTruthy();
  });

  it("keeps the picture question open when they have pictures in mind, with their own ideas", async () => {
    const supabase = fakeSupabase({ campaign_research: research(), campaign_angle_pick: withLines, campaign_concepts: onMenu });
    await run(supabase, "Use 1a and 1 idea of my own:\n- founder on camera\nI have pictures in mind for these.");
    const meta = supabase.row.metadata;
    expect(meta.campaign_concepts.chosen.map((c) => c.id)).toEqual(["1a", "o1"]);
    expect(meta.campaign_concepts.chosen[1]).toMatchObject({ idea: "founder on camera", needs_writing: true });
    expect(meta.campaign_images).toBeUndefined();
  });

  describe("the owner's own ads", () => {
    const askedOwn = { version: 1, product_id: "p1", asked_at: "t", answer: null, asset_ids: [], reconcile: null };
    const seen = [{ asset_id: "a1", image_kind: "finished_ad", depicts: "x", name: "spring.png" }, { asset_id: "a2", image_kind: "finished_ad", depicts: "y", name: "summer.png" }, { asset_id: "a3", image_kind: "finished_ad", depicts: "z", name: "fall.png" }];

    it("takes the images attached to the reply as the answer", async () => {
      const supabase = fakeSupabase({ campaign_research: research(), campaign_own_ads: askedOwn });
      await run(supabase, "here you go", { extractProvided: async () => [], gatherArgs: { sharedImages: seen.slice(0, 2), referenceUrls: [], turnAssetIds: ["a1", "a2"] } });
      expect(supabase.row.metadata.campaign_own_ads).toMatchObject({ answer: "shared", from_earlier: false });
      expect(supabase.row.metadata.campaign_own_ads.items.map((i) => i.key)).toEqual(["a1", "a2"]);
      expect(supabase.row.metadata.campaign_research.sections.creatives.shared.map((c) => c.name)).toEqual(["spring.png", "summer.png"]);
    });

    /**
     * ⚠️ OWNER CALL 2026-09-29: WHAT THEY GAVE EARLIER IS THE ANSWER. Ads tagged in the first
     * message, a reference to copy, a description: read once when the step opens, and the
     * question is never put.
     */
    it("records what they provided earlier in the chat and never asks", async () => {
      const supabase = fakeSupabase({ campaign_research: research() });
      const extractProvided = vi.fn(async () => [{ key: "a1", source: "own_ad", asset_id: "a1" }, { key: "desc-1", source: "describe", description: "a dog in a bath" }]);
      await run(supabase, "$50 a day for signups, here are my ads", { extractProvided, gatherArgs: { sharedImages: seen.slice(0, 1), referenceUrls: [] } });
      expect(extractProvided).toHaveBeenCalledTimes(1);
      expect(supabase.row.metadata.campaign_own_ads).toMatchObject({ answer: "shared", from_earlier: true });
      expect(supabase.row.metadata.campaign_own_ads.items).toHaveLength(2);
    });

    it("reads the conversation once, and only when there is something to read", async () => {
      const quiet = fakeSupabase({ campaign_research: research() });
      const extractProvided = vi.fn(async () => []);
      await run(quiet, "$50 a day for signups", { extractProvided });
      expect(extractProvided).not.toHaveBeenCalled();
      expect(quiet.row.metadata.campaign_own_ads.earlier_checked_at).toBeTruthy();
      await run(quiet, "what happens next?", { extractProvided });
      expect(extractProvided).not.toHaveBeenCalled();
    });

    it("takes the tab or a plain no as Blot makes them, and leaves a question open", async () => {
      const tapped = fakeSupabase({ campaign_research: research(), campaign_own_ads: askedOwn });
      await run(tapped, GENERATE_ALL_TEXT);
      expect(tapped.row.metadata.campaign_own_ads.answer).toBe("generate");
      const no = fakeSupabase({ campaign_research: research(), campaign_own_ads: askedOwn });
      await run(no, "no, I don't have any");
      expect(no.row.metadata.campaign_own_ads.answer).toBe("generate");
      const question = fakeSupabase({ campaign_research: research(), campaign_own_ads: askedOwn });
      await run(question, "what kind of images work best?");
      expect(question.row.metadata.campaign_own_ads.answer).toBeNull();
    });

    it("drops the ad they name when they shared more than the budget reads", async () => {
      // $20 a day on a rough $10-a-day floor per ad reads two ads, so three is over.
      const shared = { ...research(buildCreativesSection({ sharedImages: seen }).shared), intake: { daily_budget_cents: 2000, goal: "signups" } };
      const over = { ...askedOwn, answer: "shared", asset_ids: ["a1", "a2", "a3"], reconcile: { asked_at: "t", own_count: 3, target: 2, decision: null, dropped: [] } };
      const supabase = fakeSupabase({ campaign_research: shared, campaign_own_ads: over });
      await run(supabase, "drop #fall");
      expect(supabase.row.metadata.campaign_own_ads.reconcile).toMatchObject({ decision: "dropped", dropped: ["a3"] });
    });

    // Dogfood 2026-09-29: "#ad7 use this one then generate the rest" re-asked the count.
    it("adds a picture attached to the answer and still reads the words for the decision", async () => {
      const under = { ...askedOwn, answer: "shared", asset_ids: ["a1"], reconcile: { asked_at: "t", own_count: 1, target: 3, decision: null, dropped: [] } };
      const supabase = fakeSupabase({ campaign_research: { ...research(), intake: { daily_budget_cents: 3000, goal: "signups" } }, campaign_own_ads: under });
      const readCount = vi.fn(async ({ text }) => (text.includes("generate the rest") ? { decision: "fill" } : null));
      await run(supabase, "#new.png use this one then generate the rest", { readCount, gatherArgs: { turnAssetIds: ["a2"] } });
      expect(readCount).toHaveBeenCalledWith(expect.objectContaining({ text: "use this one then generate the rest", gap: "under" }));
      expect(supabase.row.metadata.campaign_own_ads.reconcile).toMatchObject({ decision: "fill", own_count: 2 });
    });

    it("fills the rest or keeps what they shared when it is short", async () => {
      const under = { ...askedOwn, answer: "shared", asset_ids: ["a1"], reconcile: { asked_at: "t", own_count: 1, target: 2, decision: null, dropped: [] } };
      const fill = fakeSupabase({ campaign_research: research(), campaign_own_ads: under });
      await run(fill, FILL_REST_TEXT);
      expect(fill.row.metadata.campaign_own_ads.reconcile.decision).toBe("fill");
      const keep = fakeSupabase({ campaign_research: research(), campaign_own_ads: under });
      await run(keep, KEEP_CURRENT_TEXT);
      expect(keep.row.metadata.campaign_own_ads.reconcile.decision).toBe("keep");
    });
  });

  it("confirms the matchup on the tab, only once every ad has a picture", async () => {
    const answered = { ...asked, choices: [{ concept_id: "1a", source: "own_ad", asset_id: "x" }, { concept_id: "2a", source: "generate" }] };
    const supabase = fakeSupabase({ campaign_research: research(), campaign_concepts: chosen, campaign_images: answered });
    await run(supabase, CONFIRM_BUILD_TEXT, { extractImages: vi.fn() });
    expect(supabase.row.metadata.campaign_images.confirmed_at).toBeTruthy();
  });

  it("confirms a discount found on their page with a tap, word for word as the page says it", async () => {
    const page = { ...research(), sections: { page: { site_copy: [{ text: "Welcome! Get 20% off your first order." }] } } };
    const supabase = fakeSupabase({ campaign_research: page });
    await run(supabase, USE_DISCOUNT_TEXT, { extractTheOffer: vi.fn() });
    expect(supabase.row.metadata.campaign_offer.offer).toEqual({ text: "Get 20% off your first order", source: "page_confirmed" });
  });

  it("closes the pictures on the tab without a model call", async () => {
    const supabase = fakeSupabase({ campaign_research: research(), campaign_concepts: chosen, campaign_images: asked });
    const extractImages = vi.fn();
    await run(supabase, GENERATE_ALL_TEXT, { extractImages });
    expect(extractImages).not.toHaveBeenCalled();
    expect(supabase.row.metadata.campaign_images.choices).toEqual([{ concept_id: "1a", source: "generate" }, { concept_id: "2a", source: "generate" }]);
  });

  it("records what the read found, and keeps the step open on nothing", async () => {
    const supabase = fakeSupabase({ campaign_research: research(), campaign_concepts: chosen, campaign_images: asked });
    await run(supabase, "my photo for 1a", { extractImages: async () => [{ concept_id: "1a", source: "own_ad", asset_id: "x" }] });
    const choices = supabase.row.metadata.campaign_images.choices;
    expect(choices[0]).toEqual({ concept_id: "1a", source: "own_ad", asset_id: "x" });
    // ⚠️ One answer settles every ad: what they did not mention, Blot makes, and the matchup
    // shows it so they can correct it there.
    expect(choices.slice(1).every((c) => c.source === "generate" && c.by_default)).toBe(true);
    expect(choices.length).toBe(chosen.chosen.length);

    const silent = fakeSupabase({ campaign_research: research(), campaign_concepts: chosen, campaign_images: asked });
    await run(silent, "what do you mean?", { extractImages: async () => null });
    expect(silent.row.metadata.campaign_images.choices).toEqual([]);
  });

  // Nothing is read until the question has actually been put for these concepts.
  it("reads nothing before the picture question is asked", async () => {
    const supabase = fakeSupabase({ campaign_research: research(), campaign_concepts: chosen });
    const extractImages = vi.fn();
    await run(supabase, "use my photo", { extractImages });
    expect(extractImages).not.toHaveBeenCalled();
  });

  /**
   * ⚠️ A PICTURE SHARED AFTER RESEARCH RAN IS STILL A PICTURE. Live 2026-09-21: research
   * gathered with nothing shared, the owner dropped an ad in later and said "use it as
   * reference", and the step read the old snapshot and never closed.
   */
  it("sees a picture shared after research ran", async () => {
    const supabase = fakeSupabase({ campaign_research: research(), campaign_concepts: chosen, campaign_images: asked });
    const sharedImages = [{ asset_id: "late", image_kind: "finished_ad", depicts: "a chat window", leads_with: "no re-briefing" }];
    const extractImages = vi.fn(async ({ shared }) => (shared.some((c) => c.asset_id === "late") ? [{ concept_id: "1a", source: "own_ad", asset_id: "late" }] : null));
    await run(supabase, "use it for 1a", { extractImages, gatherArgs: { sharedImages, referenceUrls: [] } });
    expect(supabase.row.metadata.campaign_images.choices[0]).toEqual({ concept_id: "1a", source: "own_ad", asset_id: "late" });
    expect(supabase.row.metadata.campaign_research.sections.creatives.shared)
      .toMatchObject([{ asset_id: "late", kind: "finished_ad", shows: "a chat window", argues: "no re-briefing" }]);
  });

  // Once concepts exist the hooks are written, so the offer is never read again. This guard
  // once named a deleted record and threw on every turn, silently, inside the step's catch.
  it("stops reading for an offer once concepts exist", async () => {
    const supabase = fakeSupabase({ campaign_research: research(), campaign_concepts: conceptsUp });
    const extractTheOffer = vi.fn(async () => null);
    await run(supabase, "we're doing 20% off", { extractTheOffer });
    expect(extractTheOffer).not.toHaveBeenCalled();

    const before = fakeSupabase({ campaign_research: research() });
    await run(before, "we're doing 20% off", { extractTheOffer });
    expect(extractTheOffer).toHaveBeenCalled();
  });

  // A failed read must cost the answer, never the turn.
  it("leaves the step open when the read fails", async () => {
    const supabase = fakeSupabase({ campaign_research: research(), campaign_concepts: chosen, campaign_images: asked });
    const out = await run(supabase, "my photo for 1a", { extractImages: async () => { throw new Error("boom"); } });
    expect(supabase.row.metadata.campaign_images.choices).toEqual([]);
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
