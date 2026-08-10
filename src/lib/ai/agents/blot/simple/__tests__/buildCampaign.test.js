import { describe, it, expect, vi, beforeEach } from "vitest";

// Keep the real input schema; override only the emit so no DB/LLM is touched.
vi.mock("../proposeCampaignPlan", async (orig) => {
  const actual = await orig();
  return { ...actual, runCampaignPlanEmit: vi.fn() };
});
// The seed collaborator is spied so we can assert it's NOT called on an emit
// bail (and would be on success).
vi.mock("@/lib/ai/agents/blot/creativePhase/generation/seedCohort", () => ({
  seedCreativesFromAngles: vi.fn(() => []),
  applyAssetMapping: vi.fn((boxes) => ({ boxes, placed: [], unplaceable: [] })),
}));
vi.mock("@/lib/ai/agents/blot/creativePhase/tools/sharedHelpers", () => ({
  loadDraft: vi.fn(async () => ({ creatives: [], locked_state: {} })),
  writeDraft: vi.fn(async () => {}),
  patchPhaseState: vi.fn(async () => {}),
}));
vi.mock("@/lib/ai/agents/blot/creativePhase/tools/generateRemainingCreatives", () => ({
  insertCompletionMessage: vi.fn(async () => {}),
}));
// Asset resolution talks to storage; stub it so the mapping logic is what's
// under test. Aliases pass ids through unchanged (the real fn does that for
// anything already a uuid), and no mapped asset is a video.
vi.mock("@/services/assets/resolveAssetUrls", () => ({
  resolveAssetIdAliases: vi.fn(async (_s, _u, ids) =>
    Object.fromEntries((ids || []).filter(Boolean).map((id) => [id, id])),
  ),
  resolveAssetMedia: vi.fn(async () => ({})),
}));

import { createBuildCampaignTool } from "../buildCampaign";
import { runCampaignPlanEmit } from "../proposeCampaignPlan";
import { seedCreativesFromAngles, applyAssetMapping } from "@/lib/ai/agents/blot/creativePhase/generation/seedCohort";
import { loadDraft, patchPhaseState } from "@/lib/ai/agents/blot/creativePhase/tools/sharedHelpers";
import { PHASE_STATUSES } from "@/lib/ai/agents/blot/creativePhase/phaseState";

/**
 * The tool hands the build off DURABLY — it seeds the boxes and marks the
 * cohort `generating`, and runGeneration (kicked by the client, swept by cron)
 * executes it inside a request that stays open. It deliberately does NOT run
 * the build itself: it used to, in a detached promise that died with the chat
 * response and left drafts wedged on `generating` forever.
 */
const flippedToGenerating = () =>
  patchPhaseState.mock.calls.some(([, , , patch]) => patch?.status === PHASE_STATUSES.GENERATING);

const baseArgs = {
  daily_budget_cents: 10000,
  budget_origin: "blot_inferred",
  angles: [{ label: "Won't leak", buyer_reason: "fear of ruined floors" }],
  rationale: "grounded in the top review theme about leaks on hardwood",
  buyer_reason_map: "drivers: dry floors; objections: durability — angle 1 owns the leak fear",
};

const context = { supabase: {}, userId: "user-1" };

describe("build_campaign", () => {
  beforeEach(() => vi.clearAllMocks());

  it("returns the emit failure verbatim and never seeds or builds", async () => {
    const bounce = JSON.stringify({ error: "budget_not_confirmed", say_to_user: "name a budget first" });
    vi.mocked(runCampaignPlanEmit).mockResolvedValue(bounce);

    const tool = createBuildCampaignTool(context);
    const out = await tool.execute(baseArgs);

    expect(out).toBe(bounce);
    expect(seedCreativesFromAngles).not.toHaveBeenCalled();
    expect(flippedToGenerating()).toBe(false);
  });

  it("on a successful emit, seeds boxes and reports build_started with counts", async () => {
    vi.mocked(runCampaignPlanEmit).mockResolvedValue(
      JSON.stringify({
        plan_id: "11111111-1111-1111-1111-111111111111",
        plan_data: { test_structure: { ad_count: 4 }, product: { product_id: "p1" } },
        campaign_entity_id: "camp-1",
        campaign_name: "Ellie Pad | Sales",
      }),
    );

    const tool = createBuildCampaignTool(context);
    const out = JSON.parse(await tool.execute({ ...baseArgs, budget_origin: "user_stated" }));

    expect(out.plan_id).toBe("11111111-1111-1111-1111-111111111111");
    expect(out.build_started).toBe(true);
    expect(out.ad_count).toBe(4);
    expect(out.angle_count).toBe(1);
    expect(seedCreativesFromAngles).toHaveBeenCalledTimes(1);

    // Handed off durably, not executed here.
    expect(flippedToGenerating()).toBe(true);
  });

  const okEmit = (id) => JSON.stringify({
    plan_id: id, plan_data: { test_structure: { ad_count: 2 }, product: { product_id: "p1" } },
    campaign_entity_id: "camp-1", campaign_name: "Ellie Pad | Sales",
  });

  it("floors ad_count at the angle count so no committed angle is silently dropped", async () => {
    vi.mocked(runCampaignPlanEmit).mockResolvedValue(okEmit("22222222-2222-2222-2222-222222222222"));
    const tool = createBuildCampaignTool(context);
    await tool.execute({
      ...baseArgs,
      budget_origin: "user_stated",
      ad_count: 1, // Blot capped its arg at the clean-read ceiling...
      angles: [
        { label: "Aesthetic", buyer_reason: "hates the clinical look" },
        { label: "Pain", buyer_reason: "sick of constant washing" }, // ...but committed 2 distinct angles
      ],
    });
    // The emit must receive ad_count = 2 (floored at the angle count), never 1.
    expect(vi.mocked(runCampaignPlanEmit).mock.calls[0][0].args.ad_count).toBe(2);
  });

  const alreadyExistsEmit = (id) => JSON.stringify({
    plan_id: id,
    plan_data: { test_structure: { ad_count: 2 }, product: { product_id: "p1" } },
    campaign_entity_id: "camp-1",
    campaign_name: "Ellie Pad | Sales",
    already_existed: true,
  });

  it("surfaces an ALREADY-BUILT existing plan as-is, never re-seeding its live cohort", async () => {
    // The emit hit the draft-exists guard, which returns the existing plan with
    // already_existed:true (instead of the old bare error that rendered no card).
    // This plan's cohort already has creatives, so it must be surfaced untouched.
    vi.mocked(runCampaignPlanEmit).mockResolvedValue(alreadyExistsEmit("44444444-4444-4444-4444-444444444444"));
    vi.mocked(loadDraft).mockResolvedValueOnce({ creatives: [{ id: "c1" }, { id: "c2" }], locked_state: {} });

    const tool = createBuildCampaignTool(context);
    const out = JSON.parse(await tool.execute({ ...baseArgs, budget_origin: "user_stated" }));

    expect(out.plan_id).toBe("44444444-4444-4444-4444-444444444444");
    expect(out.already_existed).toBe(true);
    expect(out.build_started).toBe(false);

    // Critically: no re-seed, no re-kick over the live cohort.
    await new Promise((r) => setTimeout(r, 0));
    expect(seedCreativesFromAngles).not.toHaveBeenCalled();
    expect(flippedToGenerating()).toBe(false);
  });

  it("RESUMES a half-built orphan (plan row exists, no cohort) by seeding + building it", async () => {
    // The exact dogfood failure: the first build_campaign persisted the plan row
    // then died before seeding, the retry hit the guard. The orphan has no cohort,
    // so instead of surfacing an empty creative tab we resume the build on it.
    vi.mocked(runCampaignPlanEmit).mockResolvedValue(alreadyExistsEmit("55555555-5555-5555-5555-555555555555"));
    vi.mocked(loadDraft).mockResolvedValueOnce({ creatives: [], locked_state: {} }); // orphan

    const tool = createBuildCampaignTool(context);
    const out = JSON.parse(await tool.execute({ ...baseArgs, budget_origin: "user_stated" }));

    // Surfaces the SAME plan row, but now genuinely building.
    expect(out.plan_id).toBe("55555555-5555-5555-5555-555555555555");
    expect(out.build_started).toBe(true);
    expect(seedCreativesFromAngles).toHaveBeenCalledTimes(1);

    expect(flippedToGenerating()).toBe(true);
  });

  // ── Reference ads dragged in from the Research panel ──────────────────────
  // The reported bug: "generate 3 ads, use this reference for the second". Blot
  // agreed in chat, then built a completely unrelated ad. A Research reference
  // has no `assets` row by design, so it had no asset_id, so it could not be
  // named in asset_mapping, so the box built in 'generate' mode — silently.
  const REF_URL = "https://store.co/u1/references/serena-morgan.jpg?token=x";
  const refContext = (overrides = {}) => ({
    supabase: {},
    userId: "user-1",
    history: [
      { role: "user", content: "copy this ad", metadata: { image_urls: [REF_URL], reference_image_urls: [REF_URL] } },
      { role: "assistant", content: "got it" },
    ],
    ...overrides,
  });

  it("resolves a source:reference entry to the reference url shared EARLIER in the chat", async () => {
    vi.mocked(runCampaignPlanEmit).mockResolvedValue(okEmit("66666666-6666-6666-6666-666666666666"));
    const tool = createBuildCampaignTool(refContext());
    await tool.execute({
      ...baseArgs,
      budget_origin: "user_stated",
      angles: [
        { label: "Aesthetic", buyer_reason: "hates the clinical look" },
        { label: "Cost", buyer_reason: "sick of buying disposables" },
      ],
      asset_mapping: [
        { ad_index: 1, source: "reference", asset_id: null, use: "replicate", reasoning: "user said copy this ad" },
      ],
    });

    const mapping = vi.mocked(applyAssetMapping).mock.calls[0][1];
    expect(mapping).toEqual([
      { ad_index: 1, source: "reference", asset_id: null, use: "replicate", reasoning: "user said copy this ad", url: REF_URL },
    ]);
  });

  it("reports unresolved references instead of quietly generating a different ad", async () => {
    vi.mocked(runCampaignPlanEmit).mockResolvedValue(okEmit("77777777-7777-7777-7777-777777777777"));
    // No reference anywhere in the conversation — the entry can't be honored.
    const tool = createBuildCampaignTool({ supabase: {}, userId: "user-1", history: [] });
    const out = JSON.parse(await tool.execute({
      ...baseArgs,
      budget_origin: "user_stated",
      asset_mapping: [{ ad_index: 0, source: "reference", asset_id: null, use: "replicate", reasoning: "" }],
    }));

    expect(out.reference_note).toMatch(/couldn't find the reference/i);
    // And the unresolvable entry is dropped rather than binding a null image.
    expect(vi.mocked(applyAssetMapping).mock.calls[0][1]).toEqual([]);
  });

  it("serves multiple reference entries from one shared reference (both ads copy it)", async () => {
    vi.mocked(runCampaignPlanEmit).mockResolvedValue(okEmit("88888888-8888-8888-8888-888888888888"));
    const tool = createBuildCampaignTool(refContext());
    await tool.execute({
      ...baseArgs,
      budget_origin: "user_stated",
      asset_mapping: [
        { ad_index: 0, source: "reference", asset_id: null, use: "replicate", reasoning: "" },
        { ad_index: 1, source: "reference", asset_id: null, use: "like_this", reasoning: "" },
      ],
    });
    const mapping = vi.mocked(applyAssetMapping).mock.calls[0][1];
    expect(mapping.map((m) => m.url)).toEqual([REF_URL, REF_URL]);
    expect(mapping.map((m) => m.use)).toEqual(["replicate", "like_this"]);
  });

  it("leaves library entries alone — source defaults to library", async () => {
    vi.mocked(runCampaignPlanEmit).mockResolvedValue(okEmit("99999999-9999-9999-9999-999999999999"));
    const tool = createBuildCampaignTool(refContext());
    await tool.execute({
      ...baseArgs,
      budget_origin: "user_stated",
      asset_mapping: [
        { ad_index: 0, source: "library", asset_id: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa", use: "drop_in", reasoning: "" },
      ],
    });
    const mapping = vi.mocked(applyAssetMapping).mock.calls[0][1];
    expect(mapping[0].url).toBeUndefined();
    expect(mapping[0].asset_id).toBe("aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa");
  });

  it("honors an explicit ad_count above the angle count (variants)", async () => {
    vi.mocked(runCampaignPlanEmit).mockResolvedValue(okEmit("33333333-3333-3333-3333-333333333333"));
    const tool = createBuildCampaignTool(context);
    await tool.execute({
      ...baseArgs,
      budget_origin: "user_stated",
      ad_count: 4, // 4 ads across 2 angles = 2 variants each
      angles: [
        { label: "Aesthetic", buyer_reason: "hates the clinical look" },
        { label: "Pain", buyer_reason: "sick of constant washing" },
      ],
    });
    expect(vi.mocked(runCampaignPlanEmit).mock.calls[0][0].args.ad_count).toBe(4);
  });
});
