import { getCreativeContext, isEntrySaved } from "@/lib/ai/shared/generatedImagesEnvelope";

/**
 * Given chat messages in chronological order, return the Set of generated-image
 * entry ids whose "Use creative" button should be DISABLED because a NEWER card
 * targets the SAME ad box (plan_id + ad_index).
 *
 * Why: after Blot shows "Use creative for Ad 3" and the user edits the image,
 * Blot shows a fresh card for Ad 3. Both can't bind to one box, so only the
 * latest unsaved card per box keeps an active Use-creative button — the earlier
 * ones still allow Edit + Save to library, just not Use creative.
 *
 * Saved/used entries are skipped (their card shows a badge, not a button) and
 * only entries with a CONCRETE ad_index count — a null index has no definite box
 * to collide on.
 */
export function computeSupersededUseCreativeIds(messages) {
  const latestByTarget = new Map(); // "plan:ad" -> most recent entry id
  const superseded = new Set();
  for (const m of Array.isArray(messages) ? messages : []) {
    const imgs = m?.metadata?.generated_images;
    if (!Array.isArray(imgs)) continue;
    for (const e of imgs) {
      if (!e?.id || isEntrySaved(e)) continue;
      const ctx = getCreativeContext(e);
      if (!ctx || !Number.isInteger(ctx.ad_index)) continue;
      const key = `${ctx.plan_id}:${ctx.ad_index}`;
      const prev = latestByTarget.get(key);
      if (prev) superseded.add(prev); // an earlier card for this box loses its button
      latestByTarget.set(key, e.id);
    }
  }
  return superseded;
}
