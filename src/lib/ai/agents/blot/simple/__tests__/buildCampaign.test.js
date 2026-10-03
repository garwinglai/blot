import { describe, it, expect, vi, beforeEach } from "vitest";

// The emit is the plan pipeline (DB + LLM); everything after it runs for real.
vi.mock("../proposeCampaignPlan", () => ({ runCampaignPlanEmit: vi.fn() }));
vi.mock("@/lib/ai/agents/blot/creativePhase/tools/sharedHelpers", () => ({
  loadDraft: vi.fn(async () => ({ creatives: [], locked_state: {} })),
  writeDraft: vi.fn(async () => {}),
  patchPhaseState: vi.fn(async () => {}),
}));
vi.mock("@/lib/ads/campaignFlow/strategy/strategyRecord", async (orig) => ({
  ...(await orig()),
  markStrategyBuilt: vi.fn(async () => ({ persisted: true })),
}));

import { createBuildCampaignTool, structureNoteFor, buildResultForModel } from "../buildCampaign";
import { runCampaignPlanEmit } from "../proposeCampaignPlan";
import { loadDraft, writeDraft, patchPhaseState } from "@/lib/ai/agents/blot/creativePhase/tools/sharedHelpers";
import { markStrategyBuilt } from "@/lib/ads/campaignFlow/strategy/strategyRecord";
import { PHASE_STATUSES } from "@/lib/ai/agents/blot/creativePhase/phaseState";

const PRODUCT = "11111111-1111-4111-8111-111111111111";
const PLAN = "22222222-2222-4222-8222-222222222222";
const FINISHED = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const LIBRARY_REF = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const REF_URL = "https://store.co/u1/references/serena-morgan.jpg?token=x";

const ad = (angle, over = {}) => ({
  angle, angle_strategy: "cost_value", buyer_reason: `why ${angle}`, awareness: "solution_aware",
  hook: `Hook for ${angle}`, primary_text: `Body for ${angle}`, headline: `Headline for ${angle}`,
  creative_source: "generate", asset_id: null, from_owner: false, ...over,
});

const strategyWith = (ads) => ({
  objective: "SALES", daily_budget_cents: 30000, budget_origin: "owner_stated", duration_days: 14,
  geo: { scope: "national", cities: [], states: [], countries: [], radius_miles: null },
  lead_destination: null, close_rate_pct: null, lead_value_cents: null, bid_posture: "neutral",
  seed_interests: [], targeting_reason: "Broad.", offer: null, ads,
});

const scene = (adIndex, over = {}) => ({
  ad_index: adIndex, scene: `approved shot ${adIndex}`, approved_at: "2026-09-14T00:00:00.000Z", ...over,
});

function conversationFor({ ads }) {
  return {
    metadata: {
      campaign_strategy: {
        version: 2, product_id: PRODUCT, current: 1,
        versions: [{ n: 1, strategy: strategyWith(ads) }],
      },
      campaign_research: { product_id: PRODUCT, intake: { goal: "profitable sales", objective: "SALES" } },
    },
  };
}

// A plan write that succeeds and records nothing: an unpriced build writes its `unpriced` flag.
const noopChain = { update: () => noopChain, eq: () => noopChain, then: (ok) => Promise.resolve({ error: null }).then(ok) };
const contextFor = (convo, extra = {}) => ({
  supabase: { from: () => noopChain }, userId: "user-1", conversationId: "conv-1",
  mentionScope: { activeProductId: PRODUCT }, conversation: convo, history: [], ...extra,
});

const okEmit = (planData = { test_structure: { ad_count: 3 } }, extra = {}) =>
  JSON.stringify({ plan_id: PLAN, plan_data: planData, campaign_entity_id: "camp-1", campaign_name: "Blot | Sales", ...extra });

const run = async (convo, extra) => JSON.parse(await createBuildCampaignTool(contextFor(convo, extra)).execute({}));
const seededBoxes = () => vi.mocked(writeDraft).mock.calls[0]?.[3];
const flippedToGenerating = () =>
  patchPhaseState.mock.calls.some(([, , , patch]) => patch?.status === PHASE_STATUSES.GENERATING);

const THREE_ADS = [
  ad("Price", { creative_source: "owner_asset", asset_id: FINISHED }),
  ad("Speed"),
  ad("Price"),
];

describe("build_campaign", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(runCampaignPlanEmit).mockResolvedValue(okEmit());
  });

  it("takes no arguments", () => {
    const tool = createBuildCampaignTool(contextFor(conversationFor({ ads: THREE_ADS })));
    expect(Object.keys(tool.inputSchema.shape)).toEqual([]);
  });

  /**
   * ⚠️ ONE REFUSAL LEFT. The owner's agreement and an approved picture per ad were both
   * gates here; each went with the step that set it. Nothing else may be added back as a
   * gate without a step that can satisfy it, or the build refuses forever.
   */
  describe("refuses before anything is written", () => {
    it("when there is no strategy", async () => {
      const out = await run({ metadata: {} });
      expect(out.error).toBe("no_strategy");
      expect(out.say_to_user).toBeTruthy();
      expect(runCampaignPlanEmit).not.toHaveBeenCalled();
      expect(flippedToGenerating()).toBe(false);
    });

    it("and nothing else: a recorded strategy is enough to build", async () => {
      const out = await run(conversationFor({ ads: [...THREE_ADS, ad("Proof")] }));
      expect(out.error).toBeUndefined();
      expect(out.build_started).toBe(true);
      expect(runCampaignPlanEmit).toHaveBeenCalled();
    });
  });

  /** A legal declaration, made in the strategy: written onto the draft as declared, in Meta's current values. */
  it("writes the strategy's special ad categories onto the draft as a declaration", async () => {
    vi.mocked(runCampaignPlanEmit).mockResolvedValue(okEmit({ campaigns: [{ ad_sets: [{}] }] }));
    const writes = [];
    const chain = { update: (patch) => { writes.push(patch); return chain; }, eq: () => chain, then: (ok) => Promise.resolve({ error: null }).then(ok) };
    const convo = conversationFor({ ads: THREE_ADS });
    convo.metadata.campaign_strategy.versions[0].strategy.special_ad_categories = ["HOUSING", "CREDIT"];

    const out = await run(convo, { supabase: { from: () => chain } });

    expect(out.plan_data.campaigns[0]).toMatchObject({ special_ad_categories: ["HOUSING", "FINANCIAL_PRODUCTS_SERVICES"], special_ad_categories_declared: true });
    expect(writes[0].plan_data.campaigns[0].special_ad_categories_declared).toBe(true);
  });

  it("marks a plan nothing priced as unpriced, and tells Blot to say so without a figure", async () => {
    vi.mocked(runCampaignPlanEmit).mockResolvedValue(okEmit());
    const out = await run(conversationFor({ ads: THREE_ADS }));
    expect(out.plan_data.unpriced).toBe(true);
    expect(JSON.stringify(out)).toContain("no expected cost and no goal");
  });

  it("emits the plan from the recorded strategy", async () => {
    await run(conversationFor({ ads: THREE_ADS }));
    const { args } = vi.mocked(runCampaignPlanEmit).mock.calls[0][0];
    expect(args).toMatchObject({
      product_id: PRODUCT, objective: "SALES", objective_origin: "user_stated", budget_origin: "user_stated",
      ad_count: 3, user_creative_count: 1, provided_creative_count: 3, geo_scope: "national", campaign_goal: "profitable sales",
    });
  });

  /** Live 2026-09-14 (a474751b): the landing page fixes from the strategy came back in the build reply. */
  it("leaves out a landing page research already read, and passes on one it never had", async () => {
    const checked = { destination_check: { url: "https://blot.dev", status: "issues", findings: [{ issue: "Slow on phones", fix: "Trim scripts", severity: "important" }] } };
    vi.mocked(runCampaignPlanEmit).mockResolvedValue(okEmit(checked));
    const read = conversationFor({ ads: THREE_ADS });
    read.metadata.campaign_research.sections = { page: { read: true } };
    expect((await run(read)).landing_page_note).toBeUndefined();

    vi.clearAllMocks();
    vi.mocked(runCampaignPlanEmit).mockResolvedValue(okEmit(checked));
    expect((await run(conversationFor({ ads: THREE_ADS }))).landing_page_note).toContain("Slow on phones");
  });

  it("returns a pipeline bounce verbatim and seeds nothing", async () => {
    const bounce = JSON.stringify({ error: "missing_economics", say_to_user: "need a margin" });
    vi.mocked(runCampaignPlanEmit).mockResolvedValue(bounce);
    const out = await createBuildCampaignTool(contextFor(conversationFor({ ads: THREE_ADS }))).execute({});
    expect(out).toBe(bounce);
    expect(writeDraft).not.toHaveBeenCalled();
    expect(markStrategyBuilt).not.toHaveBeenCalled();
  });

  describe("on a successful emit", () => {
    const convo = () => conversationFor({ ads: THREE_ADS });

    it("seeds one box per ad in strategy order, ad_index = position", async () => {
      const out = await run(convo());
      const boxes = seededBoxes();
      expect(boxes.map((b) => b.ad_index)).toEqual([0, 1, 2]);
      expect(boxes.map((b) => b.angle.label)).toEqual(["Price", "Speed", "Price"]);
      expect(boxes[1].angle.hook).toBe("Hook for Speed");
      expect(out).toMatchObject({ plan_id: PLAN, build_started: true, ad_count: 3, angle_count: 2 });
      expect(out.ad_count_note).toBeUndefined();
    });

    /**
     * ⚠️ Dogfood 2026-09-29: an owner who brought both ads was told their images were
     * generating. Only the pictures Blot makes take time, and the handoff says which.
     */
    it("says which pictures are generating and which are the owner's, ready now", async () => {
      expect((await run(convo())).say_to_user).toContain("1 ad uses the owner's own picture as it is. The other 2 pictures are generating now");
      const theirs = [ad("Price", { creative_source: "owner_asset", asset_id: FINISHED })];
      vi.mocked(runCampaignPlanEmit).mockResolvedValue(okEmit({ test_structure: { ad_count: 1 } }));
      const out = await run(conversationFor({ ads: theirs }));
      expect(out.say_to_user).toContain("nothing is generating and the ads are ready now");
      expect(out.say_to_user).not.toContain("take a few minutes");
    });

    it("gives every box the copy the strategy recorded", async () => {
      await run(convo());
      expect(seededBoxes().map((b) => b.agreed_copy)).toEqual(THREE_ADS.map((a) => ({ primary_text: a.primary_text, headline: a.headline })));
    });

    /**
     * ⚠️ NO BOX CARRIES A SCENE. Nothing in chat writes one now, and generateOneCreative
     * art-directs each ad at render time from the angle and copy on the box. A box arriving
     * with a scene would silently skip that.
     */
    it("drops the owner's finished ad in as it is, and leaves every picture to the art director", async () => {
      await run(convo());
      const [finished, generated] = seededBoxes();
      expect(finished.provided_image).toEqual({ asset_id: FINISHED, use: "drop_in" });
      expect(seededBoxes().every((b) => !b.approved_scene)).toBe(true);
      expect(generated.provided_image).toBeNull();
    });

    it("binds a Research ad by url when it names no library image", async () => {
      const ads = [ad("Copy that ad", { creative_source: "owner_reference", asset_id: null })];
      await run(conversationFor({ ads }), {
        history: [{ role: "user", content: "copy this", metadata: { reference_image_urls: [REF_URL] } }],
      });
      expect(seededBoxes()[0].provided_image).toEqual({ asset_id: null, use: "like_this", url: REF_URL });
    });

    it("hands the cohort to generation with every gate closed, then marks the strategy built", async () => {
      await run(convo());
      const patch = vi.mocked(patchPhaseState).mock.calls[0][3];
      expect(patch.status).toBe(PHASE_STATUSES.GENERATING);
      expect(patch.confirmed_counts).toEqual({ ad_count: 3, angle_count: 2 });
      expect(patch.hard_gaps.every((g) => g.status === "closed")).toBe(true);
      expect(patch.generation_progress.total).toBe(3);
      expect(markStrategyBuilt).toHaveBeenCalledWith(expect.objectContaining({ planId: PLAN, conversationId: "conv-1" }));
    });

    it("builds every recorded ad and says so when the plan counts a different number", async () => {
      vi.mocked(runCampaignPlanEmit).mockResolvedValue(okEmit({ test_structure: { ad_count: 2 } }));
      const out = await run(convo());
      expect(seededBoxes()).toHaveLength(3);
      expect(out.ad_count).toBe(3);
      expect(out.ad_count_note).toMatch(/plan brief counts 2 ads, and the recorded strategy has 3/);
    });
  });

  it("returns a plan that already has creatives as it is, without re-seeding", async () => {
    vi.mocked(runCampaignPlanEmit).mockResolvedValue(okEmit(undefined, { already_existed: true }));
    vi.mocked(loadDraft).mockResolvedValueOnce({ creatives: [{ ad_index: 0 }], locked_state: {} });
    const out = await run(conversationFor({ ads: THREE_ADS }));
    expect(out).toMatchObject({ plan_id: PLAN, already_existed: true, build_started: false });
    expect(writeDraft).not.toHaveBeenCalled();
    expect(markStrategyBuilt).not.toHaveBeenCalled();
  });

  it("resumes seeding on a plan that exists with no creatives", async () => {
    vi.mocked(runCampaignPlanEmit).mockResolvedValue(okEmit(undefined, { already_existed: true }));
    const out = await run(conversationFor({ ads: THREE_ADS }));
    expect(out).toMatchObject({ plan_id: PLAN, build_started: true });
    expect(seededBoxes()).toHaveLength(3);
    expect(flippedToGenerating()).toBe(true);
  });
});

/** The owner read a plan with a retention ad set. When the builder can't make one, Blot says so and why. */
describe("structureNoteFor", () => {
  const wants = { structure: { customer_list_id: "l1", retention_ad_set: true, budget_control: "abo", why: "w" } };
  const plan = (adSets, explanation = null) => ({ campaigns: [{ ad_sets: Array.from({ length: adSets }, () => ({})) }], ad_set_decision: explanation ? { explanation } : null });

  it("names the builder's reason when retention was refused", () => {
    const note = structureNoteFor({ strategy: wants, planData: plan(1, "Budget can't sustain both ad sets.") });
    expect(note).toMatch(/ran prospecting only/);
    expect(note).toContain("Budget can't sustain both ad sets.");
  });

  it("says nothing when the retention ad set was built, or never asked for", () => {
    expect(structureNoteFor({ strategy: wants, planData: plan(2) })).toBeNull();
    expect(structureNoteFor({ strategy: { structure: { ...wants.structure, retention_ad_set: false } }, planData: plan(1) })).toBeNull();
  });
});

describe("what the model reads of the build", () => {
  it("drops plan_data and keeps the ids, counts and notes the handoff works from", () => {
    const raw = JSON.stringify({ plan_id: "p1", plan_data: { huge: "x".repeat(5000) }, ad_count: 3, viability_note: "v", say_to_user: "s" });
    const seen = JSON.parse(buildResultForModel(raw));
    expect(seen).toEqual({ plan_id: "p1", ad_count: 3, viability_note: "v", say_to_user: "s" });
    expect(buildResultForModel("not json")).toBe("not json");
  });

  it("is what the tool hands the model", () => {
    const t = createBuildCampaignTool({});
    expect(t.toModelOutput({ output: JSON.stringify({ plan_id: "p1", plan_data: {} }) })).toEqual({ type: "text", value: JSON.stringify({ plan_id: "p1" }) });
  });
});
