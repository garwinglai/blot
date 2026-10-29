/**
 * loadPushCreatives — the launch's gate + input, read from the plan's drafts.
 *
 * The drafts (draftStore: one ad_creatives row per ad) are the only home of a plan's ads. Before a plan can
 * go to Meta every draft must be complete; then they are regrouped into the shape the Meta
 * push reads (pushRows.buildPushRows). Read fresh on every launch, so the push always sends
 * what the owner last edited.
 *
 * Deterministic: NO LLM call, NO write. The v5 angle backfill (which may call an LLM), the
 * status change and the meta_ads record stay in the push route.
 *
 * @returns {Promise<{ok: boolean, httpStatus: number, error?: string,
 *   incomplete_ad_indices?: number[], creatives?: object[], creativeIds?: Record<number, string>,
 *   experiments?: object[], generatedAds?: object[]}>}
 */

import { deriveStatus } from "./cohortDraftShape";
import { buildPushRows, pushAssetIds } from "./pushRows";
import { resolveAssetMedia } from "@/services/assets/resolveAssetUrls";
import { loadDraftRow } from "./draftStore";

export async function loadPushCreatives({ supabase, userId, planId }) {
  const draft = await loadDraftRow(supabase, userId, planId);

  const creatives = Array.isArray(draft?.creatives) ? draft.creatives : [];
  if (creatives.length === 0) {
    return {
      ok: false,
      httpStatus: 422,
      error: "No creatives drafted yet. Chat with Blot to build at least one ad before launching.",
    };
  }

  const incomplete = creatives.filter((c) => deriveStatus(c) !== "complete");
  if (incomplete.length > 0) {
    return {
      ok: false,
      httpStatus: 422,
      error: `${incomplete.length} ad(s) still need work. Finish them with Blot in chat before launching.`,
      incomplete_ad_indices: incomplete.map((c) => c.ad_index),
    };
  }

  // The plan's ad sets key each ad to its Meta ad set (getCreativeAdSetIndex). A null here
  // degrades safely to the single consolidated ad set (index 0).
  const { data: planRow } = await supabase
    .from("campaign_plans")
    .select("plan_data")
    .eq("id", planId)
    .eq("user_id", userId)
    .maybeSingle();
  const planData = planRow?.plan_data || null;

  // The "assets" bucket is PRIVATE, so Meta can only fetch a picture through a SIGNED url
  // ("Image Wasn't Downloaded", subcode 3858258, otherwise). Signed fresh on every launch.
  let rows;
  try {
    const assetIds = pushAssetIds(creatives);
    const mediaById = assetIds.length ? await resolveAssetMedia(supabase, userId, assetIds) : {};
    rows = buildPushRows({ creatives, planData, mediaById });
  } catch (err) {
    console.error("[loadPushCreatives]", err);
    return { ok: false, httpStatus: 500, error: `Failed to prepare the ads for Meta: ${err.message}` };
  }

  if (rows.generatedAds.length === 0) {
    return {
      ok: false,
      httpStatus: 422,
      error: "No ads to launch. Every ad needs a picture before it can go to Meta.",
    };
  }

  // Each ad's own row id, so the launch records which version every Meta ad shows.
  return { ok: true, httpStatus: 200, creatives, creativeIds: draft?.creative_ids || {}, ...rows };
}
