/**
 * resolveGatherImageVision — give Blot EYES on shared images during the pre-plan
 * gather (before a creative phase / plan exists).
 *
 * The creative phase already catalogs shared images via loadCreativePhase +
 * describeProvidedImages, cached in phase_state. But that needs a planId, which
 * the gather doesn't have yet. Without this, at ANGLE time Blot only sees image
 * URLs (imageAnnotations) — it can't tell a finished "money vs disposables" ad
 * from a lifestyle shot, so it assigns an angle blind (the bug where a
 * disposables ad got labeled the aesthetic angle).
 *
 * Runs the same vision pass, cached in conversation.metadata.shared_image_vision
 * keyed by asset_id, so each image is described once per conversation. Best-
 * effort: a cache-write failure just means we describe again next turn, never a
 * hard error on the user's turn. Degrades to [] on any failure — Blot falls back
 * to the URL annotation, never blocked.
 */

import { resolveAssetMedia } from "@/services/assets/resolveAssetUrls";
import { describeProvidedImages, VISION_READ_VERSION } from "../creativePhase/vision/describeProvidedImages";

const CACHE_KEY = "shared_image_vision";

export async function resolveGatherImageVision({ supabase, userId, conversationId, conversation, assetIds }) {
  const ids = [...new Set((Array.isArray(assetIds) ? assetIds : []).filter((id) => typeof id === "string" && id))];
  if (ids.length === 0 || !supabase || !userId) return [];

  const cached = conversation?.metadata?.[CACHE_KEY] || {};
  // Media (not just url) so describeProvidedImages can route videos away from
  // the image-only vision call instead of handing it an .mp4.
  const mediaById = await resolveAssetMedia(supabase, userId, ids);

  // Describe only images we haven't seen — steady-state cost is zero.
  // A row read before the current version lacks fields the campaign steps rely on (what a
  // finished ad is testing), so it is read again once. A failed read is not retried forever.
  const current = (row) => row && (row.vision_v >= VISION_READ_VERSION || row.describe_failed);
  const undescribed = ids.filter((id) => !current(cached[id]) && mediaById[id]);
  const catalog = { ...cached };
  if (undescribed.length > 0) {
    const fresh = await describeProvidedImages(
      undescribed.map((id) => ({ asset_id: id, ...mediaById[id] })),
    );
    for (const row of fresh) if (row?.asset_id) catalog[row.asset_id] = row;
    // Fresh read → merge → write so a concurrent working_draft write (same turn)
    // isn't clobbered. Best-effort; a lost write self-heals (re-described next turn).
    try {
      const { data: cur } = await supabase
        .from("conversations")
        .select("metadata")
        .eq("id", conversationId)
        .maybeSingle();
      const meta = cur?.metadata || conversation?.metadata || {};
      await supabase
        .from("conversations")
        .update({ metadata: { ...meta, [CACHE_KEY]: catalog } })
        .eq("id", conversationId);
    } catch (err) {
      console.warn("[resolveGatherImageVision] cache write failed:", err?.message);
    }
  }

  // Attach a freshly-resolved URL (not persisted — signed URLs rotate).
  return ids
    .filter((id) => catalog[id])
    .map((id) => ({ ...catalog[id], url: mediaById[id]?.url || null, name: mediaById[id]?.name || null }));
}
