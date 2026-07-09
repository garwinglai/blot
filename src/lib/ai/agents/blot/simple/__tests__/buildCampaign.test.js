import { describe, it, expect, vi, beforeEach } from "vitest";

// Keep the real input schema; override only the emit so no DB/LLM is touched.
vi.mock("../proposeCampaignPlan", async (orig) => {
  const actual = await orig();
  return { ...actual, runCampaignPlanEmit: vi.fn() };
});
// The seed/build collaborators are spied so we can assert they're NOT called on
// an emit bail (and would be on success).
vi.mock("@/lib/ai/agents/blot/creativePhase/generation/buildCohortCreatives", () => ({
  buildCohortCreatives: vi.fn(async () => ({ filled: 0 })),
}));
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

import { createBuildCampaignTool } from "../buildCampaign";
import { runCampaignPlanEmit } from "../proposeCampaignPlan";
import { seedCreativesFromAngles } from "@/lib/ai/agents/blot/creativePhase/generation/seedCohort";
import { buildCohortCreatives } from "@/lib/ai/agents/blot/creativePhase/generation/buildCohortCreatives";
import { loadDraft } from "@/lib/ai/agents/blot/creativePhase/tools/sharedHelpers";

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
    expect(buildCohortCreatives).not.toHaveBeenCalled();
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

    // The build is kicked in a background microtask after execute returns.
    await new Promise((r) => setTimeout(r, 0));
    expect(buildCohortCreatives).toHaveBeenCalledTimes(1);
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
    expect(buildCohortCreatives).not.toHaveBeenCalled();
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

    await new Promise((r) => setTimeout(r, 0));
    expect(buildCohortCreatives).toHaveBeenCalledTimes(1);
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
