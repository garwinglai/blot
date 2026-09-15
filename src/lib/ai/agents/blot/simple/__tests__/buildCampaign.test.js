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

import { createBuildCampaignTool } from "../buildCampaign";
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

function conversationFor({ ads, scenes = [], agreed = true }) {
  return {
    metadata: {
      campaign_strategy: {
        version: 2, product_id: PRODUCT, current: 1,
        versions: [{ n: 1, strategy: strategyWith(ads) }],
        agreed_at: agreed ? "2026-09-14T00:00:00.000Z" : null, agreed_version: agreed ? 1 : null,
      },
      campaign_research: { product_id: PRODUCT, intake: { goal: "profitable sales", objective: "SALES" } },
      approved_ad_scenes: { scenes },
    },
  };
}

const contextFor = (convo, extra = {}) => ({
  supabase: {}, userId: "user-1", conversationId: "conv-1",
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

  describe("refuses before anything is written", () => {
    it("when there is no strategy", async () => {
      const out = await run({ metadata: {} });
      expect(out.error).toBe("strategy_not_agreed");
      expect(runCampaignPlanEmit).not.toHaveBeenCalled();
    });

    it("when the current strategy is not agreed", async () => {
      const out = await run(conversationFor({ ads: THREE_ADS, scenes: [scene(1), scene(2)], agreed: false }));
      expect(out.error).toBe("strategy_not_agreed");
      expect(out.say_to_user).toBeTruthy();
      expect(runCampaignPlanEmit).not.toHaveBeenCalled();
    });

    it("when an ad that needs a picture has none approved, naming drafted and undrafted ads apart", async () => {
      const ads = [...THREE_ADS, ad("Proof")];
      const out = await run(conversationFor({ ads, scenes: [scene(1), scene(2, { approved_at: null })] }));

      expect(out.error).toBe("scenes_not_approved");
      // Ad 1 runs the owner's finished ad, so it never needs a scene.
      expect(out.unapproved_ad_indexes).toEqual([2, 3]);
      expect(out.unapproved_ads_say).toBe("Ad 3 and Ad 4");
      expect(out.say_to_user).toMatch(/Ad 3 is drafted and shown, so don't redraft: call confirm_ad_scenes/);
      expect(out.say_to_user).toMatch(/Ad 4 has no picture yet: draft with propose_ad_scenes/);
      expect(runCampaignPlanEmit).not.toHaveBeenCalled();
      expect(flippedToGenerating()).toBe(false);
    });
  });

  it("emits the plan from the agreed strategy", async () => {
    await run(conversationFor({ ads: THREE_ADS, scenes: [scene(1), scene(2)] }));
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
    const read = conversationFor({ ads: THREE_ADS, scenes: [scene(1), scene(2)] });
    read.metadata.campaign_research.sections = { page: { read: true } };
    expect((await run(read)).landing_page_note).toBeUndefined();

    vi.clearAllMocks();
    vi.mocked(runCampaignPlanEmit).mockResolvedValue(okEmit(checked));
    expect((await run(conversationFor({ ads: THREE_ADS, scenes: [scene(1), scene(2)] }))).landing_page_note).toContain("Slow on phones");
  });

  it("returns a pipeline bounce verbatim and seeds nothing", async () => {
    const bounce = JSON.stringify({ error: "missing_economics", say_to_user: "need a margin" });
    vi.mocked(runCampaignPlanEmit).mockResolvedValue(bounce);
    const out = await createBuildCampaignTool(contextFor(conversationFor({ ads: THREE_ADS, scenes: [scene(1), scene(2)] }))).execute({});
    expect(out).toBe(bounce);
    expect(writeDraft).not.toHaveBeenCalled();
    expect(markStrategyBuilt).not.toHaveBeenCalled();
  });

  describe("on a successful emit", () => {
    const convo = () => conversationFor({
      ads: THREE_ADS,
      scenes: [scene(0, { reference_asset_id: LIBRARY_REF, fidelity: "exact" }), scene(1), scene(2, { reference_asset_id: LIBRARY_REF, fidelity: "exact" })],
    });

    it("seeds one box per ad in strategy order, ad_index = position", async () => {
      const out = await run(convo());
      const boxes = seededBoxes();
      expect(boxes.map((b) => b.ad_index)).toEqual([0, 1, 2]);
      expect(boxes.map((b) => b.angle.label)).toEqual(["Price", "Speed", "Price"]);
      expect(boxes[1].angle.hook).toBe("Hook for Speed");
      expect(out).toMatchObject({ plan_id: PLAN, build_started: true, ad_count: 3, angle_count: 2 });
      expect(out.ad_count_note).toBeUndefined();
    });

    it("gives every box the copy the owner agreed", async () => {
      await run(convo());
      expect(seededBoxes().map((b) => b.agreed_copy)).toEqual(THREE_ADS.map((a) => ({ primary_text: a.primary_text, headline: a.headline })));
    });

    it("drops the owner's finished ad in as it is, and a scene left at its index can't displace it", async () => {
      await run(convo());
      const [finished, generated, copied] = seededBoxes();
      expect(finished.provided_image).toEqual({ asset_id: FINISHED, use: "drop_in" });
      expect(finished.approved_scene).toBeNull();
      expect(generated.provided_image).toBeNull();
      expect(generated.approved_scene.scene).toBe("approved shot 1");
      expect(copied.provided_image).toEqual({ asset_id: LIBRARY_REF, use: "replicate" });
    });

    it("binds a Research ad by url when the approved scene names no library image", async () => {
      const ads = [ad("Copy that ad", { creative_source: "owner_reference", asset_id: null })];
      await run(conversationFor({ ads, scenes: [scene(0, { fidelity: "exact" })] }), {
        history: [{ role: "user", content: "copy this", metadata: { reference_image_urls: [REF_URL] } }],
      });
      expect(seededBoxes()[0].provided_image).toEqual({ asset_id: null, use: "replicate", url: REF_URL });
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

    it("generates nothing when an approval is gone by the time the boxes are seeded", async () => {
      const conversation = convo();
      vi.mocked(runCampaignPlanEmit).mockImplementation(async () => {
        conversation.metadata.approved_ad_scenes = { scenes: [scene(1)] };
        return okEmit();
      });
      const out = await run(conversation);
      expect(out).toMatchObject({ error: "scenes_not_approved", plan_id: PLAN, unapproved_ad_indexes: [2] });
      expect(writeDraft).not.toHaveBeenCalled();
      expect(flippedToGenerating()).toBe(false);
    });

    it("builds every agreed ad and says so when the plan counts a different number", async () => {
      vi.mocked(runCampaignPlanEmit).mockResolvedValue(okEmit({ test_structure: { ad_count: 2 } }));
      const out = await run(convo());
      expect(seededBoxes()).toHaveLength(3);
      expect(out.ad_count).toBe(3);
      expect(out.ad_count_note).toMatch(/plan brief counts 2 ads, and the agreed strategy has 3/);
    });
  });

  it("returns a plan that already has creatives as it is, without re-seeding", async () => {
    vi.mocked(runCampaignPlanEmit).mockResolvedValue(okEmit(undefined, { already_existed: true }));
    vi.mocked(loadDraft).mockResolvedValueOnce({ creatives: [{ ad_index: 0 }], locked_state: {} });
    const out = await run(conversationFor({ ads: THREE_ADS, scenes: [scene(1), scene(2)] }));
    expect(out).toMatchObject({ plan_id: PLAN, already_existed: true, build_started: false });
    expect(writeDraft).not.toHaveBeenCalled();
    expect(markStrategyBuilt).not.toHaveBeenCalled();
  });

  it("resumes seeding on a plan that exists with no creatives", async () => {
    vi.mocked(runCampaignPlanEmit).mockResolvedValue(okEmit(undefined, { already_existed: true }));
    const out = await run(conversationFor({ ads: THREE_ADS, scenes: [scene(1), scene(2)] }));
    expect(out).toMatchObject({ plan_id: PLAN, build_started: true });
    expect(seededBoxes()).toHaveLength(3);
    expect(flippedToGenerating()).toBe(true);
  });
});
