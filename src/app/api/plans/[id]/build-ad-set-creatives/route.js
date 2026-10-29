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
 * Body: { ad_set_index: number, ads: [{ angle: string, seed_asset_id?: string }] }
 */

import { getAuthUser } from "@/lib/utils/withAuth";
import { getAdSets } from "@/lib/ads/plan/adSetAccessors";
import { makeBlankCreative, deriveStatus } from "@/lib/ads/cohortDraft/cohortDraftShape";
import { updateDraft, patchPhaseState } from "@/lib/ai/agents/blot/creativePhase/tools/sharedHelpers";
import { isAdIndexTaken } from "@/lib/ads/cohortDraft/draftSave";
import { PHASE_STATUSES } from "@/lib/ai/agents/blot/creativePhase/phaseState";
import { runGeneration } from "@/lib/ai/agents/blot/creativePhase/generation/runGeneration";
import { spendGate } from "@/lib/billing/creditGate";

export const runtime = "nodejs";
export const maxDuration = 300;

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export async function POST(request, { params }) {
  const { user, error: authError, supabase } = await getAuthUser();
  if (authError || !user) return json({ error: "Unauthorized" }, 401);

  // Fail fast at zero credits. Without this the build still starts: the brief
  // call is post-paid and each image reserves individually, so the user gets a
  // half-filled cohort and an unbilled LLM call instead of a clear answer.
  const gate = await spendGate(user, supabase);
  if (gate) return gate;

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
  // across the whole cohort (the launch keys each Meta ad's draft by it). Only the
  // appended boxes are written; if another add took the same numbers first, the
  // table refuses this one and it re-reads and numbers again.
  const boxesFor = (creatives) => {
    let nextIndex = (creatives || []).reduce((m, c) => Math.max(m, c?.ad_index ?? -1), -1) + 1;
    return ads.slice(0, 10).map((a) => {
      const box = makeBlankCreative({ ad_index: nextIndex++, ad_set_role: adSetRole, ad_set_index: adSetIndex });
      const angleText = typeof a?.angle === "string" ? a.angle.trim() : "";
      box.angle = angleText ? { label: angleText.slice(0, 80), description: angleText } : null;
      if (a?.seed_asset_id) {
        // How to use the user's shared image — drop_in = run it AS-IS (no image gen,
        // just write copy), replicate = keep that ad's exact layout and swap in the
        // product + words, like_this = recreate its look around the product, seed =
        // generate a new ad from it. Blot sets this from the [SHARED IMAGES] read;
        // default drop_in so a shared image the user wants USED isn't regenerated.
        // `replicate` MUST stay in this list: falling back to drop_in would run the
        // reference ad's own pixels as the user's ad, product and all.
        const use = ["drop_in", "replicate", "like_this", "seed"].includes(a?.seed_use) ? a.seed_use : "drop_in";
        box.provided_image = { asset_id: String(a.seed_asset_id), use };
      }
      return box;
    });
  };
  let newBoxes = [];
  let creatives = [];
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      await updateDraft(supabase, user.id, planId, (current) => {
        creatives = current || [];
        newBoxes = boxesFor(creatives);
        return { creatives: [...creatives, ...newBoxes] };
      });
      break;
    } catch (err) {
      if (!isAdIndexTaken(err) || attempt === 2) throw err;
    }
  }
  console.info(
    `[chat:flow] build-ad-set-creatives wrote ${newBoxes.length} box(es) modes=`
    + JSON.stringify(newBoxes.map((b) => b.provided_image?.use || "generate")),
  );

  // Flip to GENERATING so every plan surface shows the loading state, fill the
  // open boxes (resumable — only builds what's not complete), then settle. Meter
  // against this user so image credits are debited.
  // canceled_at cleared alongside the flip — a Stop left over from an earlier
  // build would make this one bail on its first box.
  await patchPhaseState(supabase, user.id, planId, {
    status: PHASE_STATUSES.GENERATING,
    canceled_at: null,
    // A whole-draft build: an earlier one-ad build's scope would leave the new ads out of a resume.
    generation_only_ad_indexes: null,
    // A fresh start for the owner's timer, else it counts from the plan's first build.
    generation_progress: {
      total: (creatives || []).length + newBoxes.length,
      completed: (creatives || []).filter((c) => deriveStatus(c) === "complete").length,
      current_angle: null,
      started_at: new Date().toISOString(),
    },
  });
  // ⚠️ THROUGH THE ONE OWNER OF A BUILD (pre-launch audit 2026-10-11). Built inline here with no
  // lease, a draft panel open at the same time saw GENERATING with no live lease and started a
  // second build over the same ads, each drawn and paid for twice, and this route's settle then
  // flipped the draft to ready mid-build. runGeneration takes the lease, hands over between runs
  // and settles the draft itself.
  try {
    const result = await runGeneration({ supabase, userId: user.id, planId });
    console.info(`[chat:flow] build-ad-set-creatives ran result=${JSON.stringify(result)}`);
    return json({ ok: true, requested: newBoxes.length, ...result });
  } catch (err) {
    console.error("[chat:flow] build-ad-set-creatives generation_failed", err);
    return json({ error: err?.message || "generation_failed" }, 500);
  }
}
