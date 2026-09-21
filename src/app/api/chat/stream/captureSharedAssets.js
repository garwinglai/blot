/**
 * Everything the owner shares in chat, kept where every later turn can find it.
 *
 * #-mentioned library assets and drag-drop uploads go two places: onto the working draft
 * (persistAssetMentions), and onto the conversation's own durable list
 * (persistSharedAssetIds), which is the one the build_campaign flow has.
 *
 * ⚠️ RUN THIS BEFORE ANY TURN CAN RETURN EARLY. Live 2026-09-17: the first campaign
 * message shared three finished ads AND asked for three ads, but that turn answered with
 * the build-method card and returned before the main path, so nothing was saved. Research
 * two turns later saw no creatives, and Blot designed three ads from scratch over the
 * owner's own. That card is gone, but the new-campaign card still returns early and the
 * next one will too — this stays ahead of all of them.
 *
 * Best-effort on both writes: a failure costs the memory of an asset, never the turn.
 */
import { persistAssetMentions } from "@/lib/ai/agents/blot/stateHelpers/persistAssetMentions";
import { persistSharedAssetIds } from "@/lib/ai/agents/blot/stateHelpers/persistSharedAssetIds";

/** The asset ids carried by this turn's uploads. Pure. */
export function uploadedAssetIds(productImages) {
  return (Array.isArray(productImages) ? productImages : [])
    .map((p) => p?.assetId)
    .filter((id) => typeof id === "string" && id.length > 0);
}

export async function captureSharedAssets({ supabase, userId, conversationId, conversation, mentions, productImages }) {
  const uploaded = uploadedAssetIds(productImages);
  const mentioned = (mentions?.assets || []).filter((id) => typeof id === "string" && id.length > 0);
  if (!mentioned.length && !uploaded.length) return { shared: 0 };

  try {
    await persistAssetMentions({ supabase, userId, conversationId, conversation, mentions, extraAssetIds: uploaded });
  } catch { /* no working draft on the one-shot build flow */ }
  try {
    await persistSharedAssetIds({ supabase, userId, conversationId, conversation, assetIds: [...mentioned, ...uploaded] });
  } catch { /* the turn still answers without the memory */ }
  return { shared: mentioned.length + uploaded.length };
}
