/**
 * The shape of one reviewable part in an ad-redraft proposal, and the readers
 * that build it.
 *
 * Shared by the two things that can produce a proposal: the chat tool
 * (propose_ad_regeneration, which builds the whole set at once) and the
 * per-row redraft button on the card (which rebuilds exactly one). Both have to
 * emit the SAME shape or the card would render one of them wrong, so the shape
 * lives here rather than in either caller.
 *
 * A change is:
 *   { kind: "copy",  field, current, proposed, unchanged?, reason? }
 *   { kind: "media", media_type, label, current_urls[], proposed_urls[],
 *                    asset_id | cards[] }
 *
 * A requested part is NEVER dropped. When the regeneration comes back identical
 * to what's on the ad (or comes back empty), the row still appears, flagged
 * `unchanged` — so the card shows every part the user asked about and offers a
 * redraft button on it. Dropping it instead left the user staring at a card
 * missing a row they'd explicitly ticked, with nothing saying why.
 */

import { resolveAssetUrls } from "@/services/assets/resolveAssetUrls";
// The same reader the write guard compares against — one definition of "what
// this field says today", so a proposal's baseline can never drift from the
// baseline the endpoint checks it with.
import { currentCopyValue } from "@/lib/ads/cohortDraft/rowBaseline";

export const COPY_FIELDS = ["headline", "primary_text", "cta", "description"];

/**
 * One copy change. Always returns a row for the requested field — see the
 * `unchanged` note in the module header. `reason` distinguishes the two ways a
 * row can come back with nothing to approve, because they mean different things:
 * `same_as_current` is the model landing on the same line twice (redraft for a
 * different take), `not_generated` is the field missing from the response
 * entirely (a generation problem, not a taste one).
 */
export function buildCopyChange(box, field, proposed) {
  const current = currentCopyValue(box, field) || "";
  if (proposed == null || String(proposed).trim() === "") {
    return { kind: "copy", field, current, proposed: current, unchanged: true, reason: "not_generated" };
  }
  if (String(proposed).trim() === current.trim()) {
    return { kind: "copy", field, current, proposed: current, unchanged: true, reason: "same_as_current" };
  }
  return { kind: "copy", field, current, proposed: String(proposed) };
}

/**
 * The media change, with signed preview URLs on both sides so the card can show
 * old-vs-new without a second round trip.
 *
 * `current` carries the asset id(s) the proposal was built against — URLs are
 * for the eye, ids are what the write guard compares.
 */
export async function buildMediaChange(supabase, userId, box, mediaResult) {
  if (mediaResult?.cards) {
    const currentIds = (box.cards || []).map((c) => c?.asset_id || null);
    const proposedIds = mediaResult.cards.map((c) => c?.asset_id).filter(Boolean);
    const urls = await resolveAssetUrls(supabase, userId, [...currentIds.filter(Boolean), ...proposedIds]);
    // One card redrawn shows that card, then and now, not the whole set twice (live test 2026-10-05).
    const one = Number.isInteger(mediaResult.card_redrawn) ? mediaResult.card_redrawn - 1 : null;
    const shown = (ids) => (one == null ? ids : [ids[one]]).map((id) => urls[id]).filter(Boolean);
    return {
      kind: "media",
      media_type: "carousel",
      label: one == null ? "Carousel images" : `Carousel card ${one + 1}`,
      current: currentIds,
      current_urls: shown(currentIds),
      proposed_urls: shown(mediaResult.cards.map((c) => c?.asset_id)),
      cards: mediaResult.cards,
      // The written cards (v2), so the next redraw starts from what these cards say and show.
      ...(mediaResult.angle && { angle: mediaResult.angle }),
    };
  }
  if (!mediaResult?.assetId) return null;
  const ids = [box.asset_id, mediaResult.assetId].filter(Boolean);
  const urls = await resolveAssetUrls(supabase, userId, ids);
  return {
    kind: "media",
    media_type: mediaResult.mediaType || "image",
    label: mediaResult.mediaType === "video" ? "Ad video" : "Ad image",
    current: box.asset_id || null,
    current_urls: box.asset_id && urls[box.asset_id] ? [urls[box.asset_id]] : [],
    proposed_urls: [urls[mediaResult.assetId] || mediaResult.previewUrl].filter(Boolean),
    asset_id: mediaResult.assetId,
    // What the new picture SAYS. Rides with the image so approving the redraw
    // keeps the box's record of its own words honest. `undefined` means the
    // words didn't change, so no patch is emitted for it.
    ...(mediaResult.overlay !== undefined && { overlay: mediaResult.overlay }),
    ...(mediaResult.angle && { angle: mediaResult.angle }),
  };
}
