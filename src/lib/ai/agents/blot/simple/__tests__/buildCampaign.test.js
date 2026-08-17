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
  // The transfer of owner-approved pictures onto the boxes (issue #8). Stubbed as a
  // pass-through with nothing missing; the step-0 gate is what these tests exercise,
  // and applyApprovedScenes has its own suite.
  applyApprovedScenes: vi.fn((boxes) => ({ boxes, applied: 0, missing: [] })),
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
import { seedCreativesFromAngles, applyAssetMapping, applyApprovedScenes } from "@/lib/ai/agents/blot/creativePhase/generation/seedCohort";
import { loadDraft, patchPhaseState } from "@/lib/ai/agents/blot/creativePhase/tools/sharedHelpers";
import { PHASE_STATUSES } from "@/lib/ai/agents/blot/creativePhase/phaseState";
import { angleHash } from "@/lib/ads/creative/approvedScenes";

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

/**
 * ⚠️ EVERY build now needs approved PICTURES, not just approved angles (issue #8).
 * build_campaign refuses at step 0 otherwise, before the plan row is created, so a
 * bounce can't leave an orphan plan. These helpers stand in for the propose_ad_scenes
 * → confirm_ad_scenes beat having already run.
 *
 * Scenes are generated for more indexes than any test needs, each hashed against
 * `angles[i % angles.length]` — the same expansion the gate uses — so one helper
 * serves every ad_count in this file.
 */
function approvedScenesFor(angles) {
  return {
    approved_ad_scenes: {
      scenes: Array.from({ length: 12 }, (_, i) => ({
        ad_index: i,
        scene: `an owner-approved shot for ad ${i}`,
        angle_hash: angleHash(angles[i % angles.length]),
        approved_at: "2026-08-11T00:00:00.000Z",
        source: "blot",
      })),
    },
  };
}

const ctxFor = (angles = baseArgs.angles, extra = {}) => ({
  supabase: {},
  userId: "user-1",
  conversation: { metadata: approvedScenesFor(angles) },
  ...extra,
});

const context = ctxFor();

describe("build_campaign", () => {
  beforeEach(() => vi.clearAllMocks());

  // ── THE PICTURE GATE (issue #8) ────────────────────────────────────────────
  //
  // Agreeing the angles used to be the last word before build_campaign wrote a
  // ~200-word image prompt per ad by itself and spent credits on it. Three ads
  // shipped wrong because of it. Now the build refuses unless the owner has
  // approved every picture.
  describe("the picture gate", () => {
    it("refuses to build when no picture has been approved", async () => {
      const tool = createBuildCampaignTool({ supabase: {}, userId: "user-1", conversation: { metadata: {} } });
      const out = JSON.parse(await tool.execute({ ...baseArgs, budget_origin: "user_stated" }));

      expect(out.error).toBe("scenes_not_approved");
      expect(out.unapproved_ad_indexes).toEqual([0]);
      expect(out.say_to_user).toMatch(/propose_ad_scenes/);
      expect(out.say_to_user).toMatch(/confirm_ad_scenes/);
    });

    // ⚠️ ORDERING IS THE POINT. Bouncing after runCampaignPlanEmit would leave a
    // campaign_plans row with no cohort — the orphan-draft bug this repo already
    // had to fix once. So the gate runs before the plan is created at all.
    it("refuses BEFORE the plan row is created, so a bounce leaves no orphan", async () => {
      const tool = createBuildCampaignTool({ supabase: {}, userId: "user-1", conversation: { metadata: {} } });
      await tool.execute({ ...baseArgs, budget_origin: "user_stated" });

      expect(runCampaignPlanEmit).not.toHaveBeenCalled();
      expect(seedCreativesFromAngles).not.toHaveBeenCalled();
      expect(flippedToGenerating()).toBe(false);
    });

    it("treats a DRAFTED but unapproved scene as not approved", async () => {
      // propose_ad_scenes parks drafts in the same place. A draft the owner never
      // said go to is not consent.
      const drafted = approvedScenesFor(baseArgs.angles);
      drafted.approved_ad_scenes.scenes = drafted.approved_ad_scenes.scenes.map((s) => ({
        ...s, approved_at: null,
      }));
      const tool = createBuildCampaignTool({
        supabase: {}, userId: "user-1", conversation: { metadata: drafted },
      });
      const out = JSON.parse(await tool.execute({ ...baseArgs, budget_origin: "user_stated" }));
      expect(out.error).toBe("scenes_not_approved");
      expect(runCampaignPlanEmit).not.toHaveBeenCalled();
    });

    // ⚠️⚠️ THE APPROVAL SURVIVES A RETYPED ANGLE. This gate used to hash the angle
    // into the approval and drop it on any mismatch, which sounds right and was
    // unshippable: the model retypes the angles on every call from its own prose and
    // paraphrases as it goes ("Product Novelty / AI Automation" → "AI Automation"), so
    // approvals the owner had just given evaporated, the build bounced, and Blot went
    // back to re-draft shots that were already agreed. Identity is ad_index now.
    it("builds even when the angle text was reworded between approval and build", async () => {
      vi.mocked(runCampaignPlanEmit).mockResolvedValue(okEmit("bbbbbbb5-5555-5555-5555-555555555555"));
      const tool = createBuildCampaignTool(ctxFor([
        { label: "Product Novelty / AI Automation", buyer_reason: "dreads the setup" },
      ]));
      const out = JSON.parse(await tool.execute({
        ...baseArgs,
        budget_origin: "user_stated",
        // Same idea, the model's words this turn.
        angles: [{ label: "AI Automation", buyer_reason: "dreads setting it all up" }],
      }));

      expect(out.error).toBeUndefined();
      expect(out.build_started).toBe(true);
    });

    it("tells Blot NOT to re-draft a shot that is drafted but unapproved", async () => {
      // The other half of the same loop: this branch used to say "call
      // propose_ad_scenes", so a build that bounced for a missing approval sent Blot
      // off to redraw the very picture the owner was in the middle of reading.
      const drafted = approvedScenesFor(baseArgs.angles);
      drafted.approved_ad_scenes.scenes = drafted.approved_ad_scenes.scenes.map((s) => ({
        ...s, approved_at: null,
      }));
      const tool = createBuildCampaignTool({
        supabase: {}, userId: "user-1", conversation: { metadata: drafted },
      });
      const out = JSON.parse(await tool.execute({ ...baseArgs, budget_origin: "user_stated" }));

      expect(out.error).toBe("scenes_not_approved");
      expect(out.say_to_user).toMatch(/already drafted/);
      expect(out.say_to_user).toMatch(/Do NOT re-draft/);
      expect(out.say_to_user).toMatch(/confirm_ad_scenes/);
      expect(runCampaignPlanEmit).not.toHaveBeenCalled();
    });

    it("builds once every picture is approved", async () => {
      vi.mocked(runCampaignPlanEmit).mockResolvedValue(okEmit("bbbbbbb1-1111-1111-1111-111111111111"));
      const tool = createBuildCampaignTool(context);
      const out = JSON.parse(await tool.execute({ ...baseArgs, budget_origin: "user_stated" }));

      expect(out.error).toBeUndefined();
      expect(out.build_started).toBe(true);
      expect(flippedToGenerating()).toBe(true);
    });

    it("closes the scenes gate alongside counts and angles", async () => {
      vi.mocked(runCampaignPlanEmit).mockResolvedValue(okEmit("bbbbbbb2-2222-2222-2222-222222222222"));
      const tool = createBuildCampaignTool(context);
      await tool.execute({ ...baseArgs, budget_origin: "user_stated" });

      const patch = patchPhaseState.mock.calls.find(([, , , p]) => p?.hard_gaps)?.[3];
      const byId = Object.fromEntries((patch.hard_gaps || []).map((g) => [g.id, g.status]));
      expect(byId.counts_confirmed).toBe("closed");
      expect(byId.angles_confirmed).toBe("closed");
      expect(byId.scenes_confirmed).toBe("closed");
    });

    it("bails without flipping to generating when a box ends up with no approved shot", async () => {
      // Backstop to step 0: the preflight sized its check off the pre-emit ad count,
      // so an emitted plan with MORE boxes must not generate the extras unreviewed.
      vi.mocked(runCampaignPlanEmit).mockResolvedValue(okEmit("bbbbbbb3-3333-3333-3333-333333333333"));
      vi.mocked(applyApprovedScenes).mockReturnValueOnce({ boxes: [], applied: 1, missing: [3] });

      const tool = createBuildCampaignTool(context);
      const out = JSON.parse(await tool.execute({ ...baseArgs, budget_origin: "user_stated" }));

      expect(out.error).toBe("scenes_not_approved");
      expect(out.unapproved_ad_indexes).toEqual([3]);
      expect(flippedToGenerating()).toBe(false);
    });
  });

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
    const tool = createBuildCampaignTool(ctxFor([
      { label: "Aesthetic", buyer_reason: "hates the clinical look" },
      { label: "Pain", buyer_reason: "sick of constant washing" },
    ]));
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
    conversation: { metadata: approvedScenesFor(baseArgs.angles) },
    history: [
      { role: "user", content: "copy this ad", metadata: { image_urls: [REF_URL], reference_image_urls: [REF_URL] } },
      { role: "assistant", content: "got it" },
    ],
    ...overrides,
  });

  it("resolves a source:reference entry to the reference url shared EARLIER in the chat", async () => {
    vi.mocked(runCampaignPlanEmit).mockResolvedValue(okEmit("66666666-6666-6666-6666-666666666666"));
    const twoAngles = [
      { label: "Aesthetic", buyer_reason: "hates the clinical look" },
      { label: "Cost", buyer_reason: "sick of buying disposables" },
    ];
    const tool = createBuildCampaignTool(refContext({
      conversation: { metadata: approvedScenesFor(twoAngles) },
    }));
    await tool.execute({
      ...baseArgs,
      budget_origin: "user_stated",
      angles: twoAngles,
      asset_mapping: [
        { ad_index: 1, source: "reference", asset_id: null, use: "replicate", reasoning: "user said copy this ad" },
      ],
    });

    const mapping = vi.mocked(applyAssetMapping).mock.calls[0][1];
    expect(mapping).toEqual([
      { ad_index: 1, source: "reference", asset_id: null, use: "replicate", reasoning: "user said copy this ad", url: REF_URL },
    ]);
  });

  // ⚠️ THIS USED TO BUILD AND ATTACH A NOTE. Live 2026-08-14 it did exactly that:
  // three ads generated, a plan row written, and the owner told afterwards that the
  // image they had tagged "didn't come through". Asking costs one line of chat, so
  // an unresolved reference now STOPS, before the emit and before any credit is
  // spent — the same shape as the scenes_not_approved gate above it.
  it("STOPS on an unresolved reference instead of building and apologising after", async () => {
    vi.mocked(runCampaignPlanEmit).mockResolvedValue(okEmit("77777777-7777-7777-7777-777777777777"));
    // No reference anywhere in the conversation — the entry can't be honored.
    const tool = createBuildCampaignTool(ctxFor(baseArgs.angles, { history: [] }));
    const out = JSON.parse(await tool.execute({
      ...baseArgs,
      budget_origin: "user_stated",
      asset_mapping: [{ ad_index: 0, source: "reference", asset_id: null, use: "replicate", reasoning: "" }],
    }));

    expect(out.error).toBe("reference_not_resolved");
    expect(out.unresolved_ad_indexes).toEqual([0]);
    expect(out.say_to_user).toMatch(/do not build/i);
    // Bails BEFORE the emit, so no orphan plan row is left behind.
    expect(runCampaignPlanEmit).not.toHaveBeenCalled();
    expect(applyAssetMapping).not.toHaveBeenCalled();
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

  /**
   * ⚠️ THE OWNER'S FINISHED AD, REGENERATED ANYWAY — against the REAL tool.
   *
   * finishedAdRegeneration.test.js covers this decision exhaustively but does it
   * over a local copy of the rule, which is only ever as good as the copy. This
   * one runs build_campaign itself, so the wiring is what is under test: that the
   * gate is reached, that it reads context.history, and that it stops the build
   * instead of reporting and continuing.
   *
   * The shipped failure, verbatim: the owner said "Do not generate a new image for
   * it, do not recreate it, just use those exact pixels", Blot answered "Image runs
   * pixel-for-pixel unchanged", and then sent use:"replicate".
   */
  const FINISHED = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
  const finishedAdCtx = (said) => ctxFor(baseArgs.angles, {
    history: [{ role: "user", content: said }],
    sharedImages: [{ asset_id: FINISHED, image_kind: "finished_ad", ad_ready: true }],
  });

  it("refuses to regenerate a finished ad the owner asked to run as-is", async () => {
    vi.mocked(runCampaignPlanEmit).mockResolvedValue(okEmit("bbbbbbb1-1111-1111-1111-111111111111"));
    const tool = createBuildCampaignTool(finishedAdCtx(
      "Run that image exactly as-is. Do not generate a new image for it, do not recreate it.",
    ));
    const out = JSON.parse(await tool.execute({
      ...baseArgs,
      budget_origin: "user_stated",
      asset_mapping: [
        { ad_index: 0, source: "library", asset_id: FINISHED, use: "replicate", reasoning: "" },
      ],
    }));
    expect(out.error).toMatch(/regenerated instead of run/i);
    expect(out.finished_ads_being_regenerated[0].asset_id).toBe(FINISHED);
    // Nothing was built — a bounce must not leave a half-made campaign behind.
    expect(applyAssetMapping).not.toHaveBeenCalled();
    expect(flippedToGenerating()).toBe(false);
  });

  it("builds when the owner's own words asked for a new image", async () => {
    vi.mocked(runCampaignPlanEmit).mockResolvedValue(okEmit("bbbbbbb2-2222-2222-2222-222222222222"));
    const tool = createBuildCampaignTool(finishedAdCtx(
      "Here's my old ad, make one like this for the new product",
    ));
    const out = JSON.parse(await tool.execute({
      ...baseArgs,
      budget_origin: "user_stated",
      asset_mapping: [{
        ad_index: 0, source: "library", asset_id: FINISHED, use: "like_this",
        owner_said: "make one like this for the new product", reasoning: "",
      }],
    }));
    expect(out.error).toBeUndefined();
    expect(applyAssetMapping).toHaveBeenCalled();
  });

  it("builds when it is mapped drop_in, which is what they asked for", async () => {
    vi.mocked(runCampaignPlanEmit).mockResolvedValue(okEmit("bbbbbbb3-3333-3333-3333-333333333333"));
    const tool = createBuildCampaignTool(finishedAdCtx("just use those exact pixels"));
    const out = JSON.parse(await tool.execute({
      ...baseArgs,
      budget_origin: "user_stated",
      asset_mapping: [
        { ad_index: 0, source: "library", asset_id: FINISHED, use: "drop_in", reasoning: "" },
      ],
    }));
    expect(out.error).toBeUndefined();
    expect(vi.mocked(applyAssetMapping).mock.calls[0][1][0].use).toBe("drop_in");
  });

  // ── "reference" the WORD vs "reference" the SOURCE ────────────────────────
  //
  // The dogfood failure, from the real transcript: the user #-mentioned a library
  // image and wrote "reference the ad that one and create something similar for
  // Blot". `source: "reference"` means one narrow thing in this file — an ad dragged
  // in from the Research panel, with no assets row — but "reference" is also just
  // the word people use for any ad they want imitated. The model tagged the entry
  // source:"reference", the Research lookup found nothing, and the entry was
  // DELETED. All three boxes built in 'generate' mode, so the user watched Blot
  // agree to copy their best-performing ad and got three unrelated ads instead.
  const LIB_ID = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";

  it("recovers a mis-sourced reference from the asset_id the entry itself names", async () => {
    vi.mocked(runCampaignPlanEmit).mockResolvedValue(okEmit("aaaaaaa1-1111-1111-1111-111111111111"));
    // No Research reference in this conversation — only a library image.
    const tool = createBuildCampaignTool(ctxFor(baseArgs.angles, { history: [] }));
    const out = JSON.parse(await tool.execute({
      ...baseArgs,
      budget_origin: "user_stated",
      asset_mapping: [
        { ad_index: 0, source: "reference", asset_id: LIB_ID, use: "like_this", reasoning: "user said reference that ad" },
      ],
    }));

    const mapping = vi.mocked(applyAssetMapping).mock.calls[0][1];
    expect(mapping).toHaveLength(1);
    expect(mapping[0].asset_id).toBe(LIB_ID);
    expect(mapping[0].source).toBe("library");
    // The part that actually matters survives: what to DO with the image.
    expect(mapping[0].use).toBe("like_this");
    // No note: the entry named an id and the id resolved, so nothing was guessed.
    // A wrong `source` alone is not worth telling the user about.
    expect(out.reference_note).toBeUndefined();
  });

  // ⚠️ THE EXACT ENTRY FROM THE SECOND DOGFOOD FAILURE, recorded in phase_state:
  //   {"use":"replicate","source":"library","ad_index":0,"asset_id":null,
  //    "reasoning":"...the asset is in their library but treated as a reference"}
  // Fixing the source-name collision moved the model from source:"reference" to
  // source:"library" — and it STILL passed asset_id:null, taking the source from one
  // prompt rule and the null id from another. Recovery had been scoped to
  // source==="reference", so this entry fell straight through, then applyAssetMapping
  // filtered it on `asset_id || url` and dropped it with no note at all. Both boxes
  // built from scratch. Recovery is source-agnostic now for exactly this reason.
  it("recovers a source:library entry that names no id — the real dogfood shape", async () => {
    vi.mocked(runCampaignPlanEmit).mockResolvedValue(okEmit("aaaaaaa6-6666-6666-6666-666666666666"));
    const tool = createBuildCampaignTool(ctxFor(baseArgs.angles, {
      history: [],
      sharedImages: [{ asset_id: LIB_ID, image_kind: "finished_ad", ad_ready: true }],
    }));
    const out = JSON.parse(await tool.execute({
      ...baseArgs,
      budget_origin: "user_stated",
      asset_mapping: [
        { ad_index: 0, source: "library", asset_id: null, use: "replicate", reasoning: "copy exactly with blot branding" },
      ],
    }));

    const mapping = vi.mocked(applyAssetMapping).mock.calls[0][1];
    expect(mapping).toHaveLength(1);
    expect(mapping[0].asset_id).toBe(LIB_ID);
    expect(mapping[0].use).toBe("replicate");
    // Guessed, so it says so — which image got copied is reviewable.
    expect(out.reference_note).toMatch(/image the user shared/i);
  });

  it("recovers from the single shared image when the entry names no id at all", async () => {
    vi.mocked(runCampaignPlanEmit).mockResolvedValue(okEmit("aaaaaaa2-2222-2222-2222-222222222222"));
    const tool = createBuildCampaignTool(ctxFor(baseArgs.angles, {
      history: [],
      sharedImages: [{ asset_id: LIB_ID, image_kind: "finished_ad", ad_ready: true }],
    }));
    await tool.execute({
      ...baseArgs,
      budget_origin: "user_stated",
      asset_mapping: [{ ad_index: 0, source: "reference", asset_id: null, use: "replicate", reasoning: "" }],
    });

    const mapping = vi.mocked(applyAssetMapping).mock.calls[0][1];
    expect(mapping[0].asset_id).toBe(LIB_ID);
    expect(mapping[0].use).toBe("replicate");
  });

  it("does NOT guess when several shared images could be the one they meant", async () => {
    vi.mocked(runCampaignPlanEmit).mockResolvedValue(okEmit("aaaaaaa3-3333-3333-3333-333333333333"));
    const tool = createBuildCampaignTool(ctxFor(baseArgs.angles, {
      history: [],
      sharedImages: [
        { asset_id: LIB_ID, image_kind: "finished_ad" },
        { asset_id: "cccccccc-cccc-cccc-cccc-cccccccccccc", image_kind: "product_photo" },
      ],
    }));
    const out = JSON.parse(await tool.execute({
      ...baseArgs,
      budget_origin: "user_stated",
      asset_mapping: [{ ad_index: 0, source: "reference", asset_id: null, use: "replicate", reasoning: "" }],
    }));

    // Binding the wrong image is worse than saying so: WHICH ad gets copied is the
    // whole decision, so it asks rather than picking one.
    expect(out.error).toBe("reference_not_resolved");
    expect(applyAssetMapping).not.toHaveBeenCalled();
    // The candidates go back with the refusal, so Blot can ask about them by name.
    expect(out.shared_images_in_scope.map((i) => i.asset_id)).toContain(LIB_ID);
  });

  // ⚠️ THE CASE THAT SHIPPED THE WRONG AD. Two images shared, one already pinned by
  // another entry — so there is exactly ONE image left it could possibly mean, and
  // no ambiguity at all. The old rule keyed on "did the user share exactly one
  // image", so it refused to recover here and the entry was deleted. Counting the
  // UNCLAIMED set is what makes this recoverable.
  it("recovers from the lone UNCLAIMED image when another entry already claimed the other", async () => {
    vi.mocked(runCampaignPlanEmit).mockResolvedValue(okEmit("aaaaaaa5-5555-5555-5555-555555555555"));
    const OTHER = "cccccccc-cccc-cccc-cccc-cccccccccccc";
    const tool = createBuildCampaignTool(ctxFor(baseArgs.angles, {
      history: [],
      sharedImages: [
        { asset_id: LIB_ID, image_kind: "finished_ad", ad_ready: true },
        { asset_id: OTHER, image_kind: "finished_ad", ad_ready: true },
      ],
    }));
    const out = JSON.parse(await tool.execute({
      ...baseArgs,
      budget_origin: "user_stated",
      asset_mapping: [
        { ad_index: 0, source: "library", asset_id: LIB_ID, use: "replicate", reasoning: "" },
        // The one the model lost: it called a library image a Research reference.
        { ad_index: 1, source: "reference", asset_id: null, use: "like_this", reasoning: "" },
      ],
    }));

    expect(out.error).toBeUndefined();
    const mapping = vi.mocked(applyAssetMapping).mock.calls[0][1];
    expect(mapping.map((m) => m.asset_id)).toEqual([LIB_ID, OTHER]);
    // The `use` the user asked for is the load-bearing part and survives recovery.
    expect(mapping[1].use).toBe("like_this");
    // Guessed, so it says so — which image got used is reviewable.
    expect(out.reference_note).toMatch(/image the user shared/i);
  });

  // ⚠️ INVERTED 2026-08-14. This used to assert that source:"reference" beat a
  // resolvable id. That is backwards: a Research reference has NO assets row by
  // design, so an id that resolves to a real row proves the image is a LIBRARY one
  // and the model simply took `source` from the word the user said ("reference this
  // ad here"). planningBlocks warns about that in prose and the prose did not hold,
  // so the id is now read first and `source` is decided here rather than trusted.
  it("reads a resolvable id as library even when the model declared source:reference", async () => {
    vi.mocked(runCampaignPlanEmit).mockResolvedValue(okEmit("aaaaaaa4-4444-4444-4444-444444444444"));
    const tool = createBuildCampaignTool(refContext({
      sharedImages: [{ asset_id: LIB_ID, image_kind: "finished_ad" }],
    }));
    await tool.execute({
      ...baseArgs,
      budget_origin: "user_stated",
      asset_mapping: [{ ad_index: 0, source: "reference", asset_id: LIB_ID, use: "replicate", reasoning: "" }],
    });

    const mapping = vi.mocked(applyAssetMapping).mock.calls[0][1];
    expect(mapping[0].asset_id).toBe(LIB_ID);
    expect(mapping[0].source).toBe("library");
    expect(mapping[0].url).toBeUndefined();
  });

  // The original intent of the test above, kept: a REAL Research reference (no id,
  // because it has no assets row) still resolves to its url.
  it("still resolves a real Research reference, which carries no id at all", async () => {
    vi.mocked(runCampaignPlanEmit).mockResolvedValue(okEmit("aaaaaaa6-6666-6666-6666-666666666666"));
    const tool = createBuildCampaignTool(refContext({
      sharedImages: [{ asset_id: LIB_ID, image_kind: "finished_ad" }],
    }));
    await tool.execute({
      ...baseArgs,
      budget_origin: "user_stated",
      asset_mapping: [{ ad_index: 0, source: "reference", asset_id: null, use: "replicate", reasoning: "" }],
    });

    const mapping = vi.mocked(applyAssetMapping).mock.calls[0][1];
    expect(mapping[0].url).toBe(REF_URL);
    expect(mapping[0].asset_id).toBeNull();
  });

  it("counts a reference-bound ad toward the ad-count floor", async () => {
    // providedCreativeCount is what guarantees a BOX exists for every image the user
    // handed over. It keyed on asset_id only, and a reference entry carries
    // asset_id:null by design — so a reference-only mapping asked for a floor of
    // zero and could be squeezed out by a low clean-read ceiling.
    vi.mocked(runCampaignPlanEmit).mockResolvedValue(okEmit("aaaaaaa5-5555-5555-5555-555555555555"));
    const tool = createBuildCampaignTool(refContext());
    await tool.execute({
      ...baseArgs,
      budget_origin: "user_stated",
      asset_mapping: [{ ad_index: 0, source: "reference", asset_id: null, use: "replicate", reasoning: "" }],
    });
    expect(vi.mocked(runCampaignPlanEmit).mock.calls[0][0].args.provided_creative_count).toBe(1);
  });

  it("honors an explicit ad_count above the angle count (variants)", async () => {
    vi.mocked(runCampaignPlanEmit).mockResolvedValue(okEmit("33333333-3333-3333-3333-333333333333"));
    const tool = createBuildCampaignTool(ctxFor([
      { label: "Aesthetic", buyer_reason: "hates the clinical look" },
      { label: "Pain", buyer_reason: "sick of constant washing" },
    ]));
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
