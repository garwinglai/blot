/**
 * POST /api/plans/[id]/build-ad-set-creatives
 *
 * Called from the plan-update apply handler when the user approves an add_ad_set
 * change that carries an `ads` list. Writes an ad box per requested ad (bound to
 * the new set's ad_set_index, seeded with the discussed angle + any shared image)
 * and kicks the existing creative-build orchestrator to fill them — the same
 * GENERATING loading state the plan's initial creatives use, so every plan surface
 * shows progress and the user reviews the results in the Creatives tab.
 *
 * Gated behind NEXT_PUBLIC_AD_SET_GENERATION (default off) so applying an
 * add_ad_set never spends image credits until the loop is dogfooded.
 *
 * Body: { ad_set_index: number, ads: [{ angle: string, seed_asset_id?: string }] }
 */

import { getAuthUser } from "@/lib/utils/withAuth";
import { adSetGenerationEnabled } from "@/lib/ads/adSetGenerationEnabled";
import { getAdSets } from "@/lib/ads/plan/adSetAccessors";
import { makeBlankCreative } from "@/lib/ads/cohortDraft/cohortDraftShape";
import { loadDraft, writeDraft, patchPhaseState } from "@/lib/ai/agents/blot/creativePhase/tools/sharedHelpers";
import { PHASE_STATUSES } from "@/lib/ai/agents/blot/creativePhase/phaseState";
import { buildCohortCreatives } from "@/lib/ai/agents/blot/creativePhase/generation/buildCohortCreatives";

export const runtime = "nodejs";
export const maxDuration = 300;

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export async function POST(request, { params }) {
  // Flag gate: off → no boxes written, no credits spent. The plan structure +
  // targeting were already applied by the PATCH; the user builds creatives via
  // the normal "Build the ads" flow.
  if (!adSetGenerationEnabled()) return json({ skipped: true, reason: "disabled" });

  const { user, error: authError, supabase } = await getAuthUser();
  if (authError || !user) return json({ error: "Unauthorized" }, 401);

  const { id: planId } = await params;
  const body = await request.json().catch(() => ({}));
  const adSetIndex = Number(body?.ad_set_index);
  const ads = Array.isArray(body?.ads) ? body.ads : [];
  console.info(
    `[chat:flow] build-ad-set-creatives START planId=${planId} adSetIndex=${adSetIndex} adsCount=${ads.length}`,
  );
  if (!planId || !Number.isInteger(adSetIndex) || adSetIndex < 0 || ads.length === 0) {
    console.warn(`[chat:flow] build-ad-set-creatives invalid_input planId=${planId} adSetIndex=${adSetIndex} adsCount=${ads.length}`);
    return json({ error: "invalid_input" }, 400);
  }

  const { data: plan } = await supabase
    .from("campaign_plans")
    .select("*")
    .eq("id", planId)
    .eq("user_id", user.id)
    .single();
  if (!plan) return json({ error: "plan_not_found" }, 404);

  // The new set must actually exist (the PATCH added it before this call).
  const adSets = getAdSets(plan.plan_data) || [];
  if (adSetIndex >= adSets.length) return json({ error: "ad_set_out_of_range" }, 400);
  const role = adSets[adSetIndex]?.role || "prospecting";
  const adSetRole = role === "retargeting" || role === "retention" ? "retargeting" : "cold";

  // Append one box per requested ad, bound to the new set. ad_index is unique
  // across the whole cohort (the bridge keys binds by it).
  const { creatives, locked_state } = await loadDraft(supabase, user.id, planId);
  let nextIndex = (creatives || []).reduce((m, c) => Math.max(m, c?.ad_index ?? -1), -1) + 1;
  const newBoxes = ads.slice(0, 10).map((a) => {
    const box = makeBlankCreative({ ad_index: nextIndex++, ad_set_role: adSetRole, ad_set_index: adSetIndex });
    const angleText = typeof a?.angle === "string" ? a.angle.trim() : "";
    box.angle = angleText ? { label: angleText.slice(0, 80), description: angleText } : null;
    if (a?.seed_asset_id) {
      // How to use the user's shared image — drop_in = run it AS-IS (no image gen,
      // just write copy), like_this = recreate its look around the product, seed =
      // generate a new ad from it. Blot sets this from the [SHARED IMAGES] read;
      // default drop_in so a shared image the user wants USED isn't regenerated.
      const use = ["drop_in", "like_this", "seed"].includes(a?.seed_use) ? a.seed_use : "drop_in";
      box.provided_image = { asset_id: String(a.seed_asset_id), use };
    }
    return box;
  });
  await writeDraft(supabase, user.id, planId, [...(creatives || []), ...newBoxes], locked_state);
  console.info(
    `[chat:flow] build-ad-set-creatives wrote ${newBoxes.length} box(es) modes=`
    + JSON.stringify(newBoxes.map((b) => b.provided_image?.use || "generate")),
  );

  // Flip to GENERATING so every plan surface shows the loading state, fill the
  // open boxes (resumable — only builds what's not complete), then settle. Meter
  // against this user so image credits are debited.
  await patchPhaseState(supabase, user.id, planId, { status: PHASE_STATUSES.GENERATING });
  try {
    const result = await buildCohortCreatives({
      ctx: { imageModel: null, userId: user.id, supabase },
      supabase,
      userId: user.id,
      planId,
      plan,
    });
    console.info(`[chat:flow] build-ad-set-creatives DONE result=${JSON.stringify(result)}`);
    return json({ ok: true, requested: newBoxes.length, ...result });
  } catch (err) {
    console.error("[chat:flow] build-ad-set-creatives generation_failed", err);
    return json({ error: err?.message || "generation_failed" }, 500);
  } finally {
    await patchPhaseState(supabase, user.id, planId, { status: PHASE_STATUSES.READY_FOR_EDIT });
  }
}
