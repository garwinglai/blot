import { competitorPathPattern } from "@/lib/assets/competitorReference";

/**
 * Mirror a saved competitor ad into the `assets` library so it is taggable with
 * `@`/`#` in chat.
 *
 * The bytes are already in our bucket by the time this runs — storeCreativeThumbnail
 * copies them there so a saved ad survives Meta's signed-url expiry. All this adds
 * is the row that makes them visible to the asset pickers and the mention search.
 *
 * ⚠️ It lands under <user>/competitor/, which is what keeps it out of every
 * surface that binds an asset to the owner's own ad. Read the header of
 * lib/assets/competitorReference.js before changing where it is written.
 *
 * Best-effort by design: a save that lands the research row but fails to mirror
 * is a taggability problem, not a lost save, so callers do not fail on it.
 *
 * @returns {Promise<{id: string}|null>}
 */
export async function upsertReferenceAsset(supabase, userId, { storagePath, mimeType, byteSize, pageName, searchTerm, sourceUrl }) {
  if (!supabase || !userId || !storagePath) return null;
  try {
    // Idempotent on storage_path: re-saving the same ad overwrites the object
    // (upsert: true in storeCreativeThumbnail), so it must not mint a second row.
    const { data: existing } = await supabase
      .from("assets")
      .select("id")
      .eq("user_id", userId)
      .eq("storage_path", storagePath)
      .maybeSingle();
    if (existing?.id) return { id: existing.id };

    const label = (pageName || "Competitor ad").trim();
    const { data, error } = await supabase
      .from("assets")
      .insert({
        user_id: userId,
        // What the owner will type after `#`, so it reads as the brand it came
        // from rather than a Meta ad id.
        file_name: referenceFileName(label, storagePath),
        file_type: "image",
        file_size: Number.isFinite(byteSize) ? byteSize : 0,
        storage_path: storagePath,
        mime_type: mimeType || "image/jpeg",
        // NOT a new asset_category: a CHECK constraint allows only
        // logo/product/screenshot/hero/lifestyle/general, and widening it is a
        // schema change. The <user>/competitor/ storage path is the marker —
        // see lib/assets/competitorReference.js.
        asset_category: "general",
        source_url: sourceUrl || null,
        description: searchTerm
          ? `Competitor ad by ${label}, saved from Ad Library research for "${searchTerm}".`
          : `Competitor ad by ${label}, saved from Ad Library research.`,
      })
      .select("id")
      .single();
    if (error) {
      console.error("[referenceAsset] insert failed:", error);
      return null;
    }
    return data;
  } catch (err) {
    console.error("[referenceAsset] failed:", err);
    return null;
  }
}

/** "K9 Ballistics Dog Beds" -> "k9-ballistics-dog-beds-3012.jpg" */
function referenceFileName(label, storagePath) {
  const ext = (storagePath.split(".").pop() || "jpg").toLowerCase();
  const base = label.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "competitor-ad";
  // Two ads from the same brand must not collide into one `#` token.
  const suffix = storagePath.replace(/\.[^.]+$/, "").slice(-4);
  return `${base}-${suffix}.${ext}`;
}

/**
 * Which of `assetIds` are saved competitor creative.
 *
 * ⚠️ Server-side half of the exclusion. The asset pickers already filter these
 * out, but a picker is UI: the bind endpoint is the only chokepoint that every
 * write goes through, and "someone else's ad must not become your ad creative"
 * is a policy rule, not a presentation preference. Empty array when nothing
 * matches, so callers can branch on length.
 *
 * @returns {Promise<string[]>}
 */
export async function findCompetitorReferenceIds(supabase, userId, assetIds) {
  const ids = [...new Set((Array.isArray(assetIds) ? assetIds : []).filter(Boolean))];
  if (!supabase || !userId || ids.length === 0) return [];
  const { data, error } = await supabase
    .from("assets")
    .select("id")
    .eq("user_id", userId)
    .like("storage_path", competitorPathPattern(userId))
    .in("id", ids);
  if (error) {
    // Failing open would let the thing this guards against through, so a broken
    // check reads as "cannot confirm these are safe".
    console.error("[referenceAsset] competitor check failed:", error);
    return ids;
  }
  return (data || []).map((r) => r.id);
}

/**
 * Drop the mirrored row when the owner unsaves. The storage object is GC'd
 * separately by removeStoredThumbnail.
 */
export async function deleteReferenceAsset(supabase, userId, storagePath) {
  if (!supabase || !userId || !storagePath) return;
  try {
    await supabase
      .from("assets")
      .delete()
      .eq("user_id", userId)
      .eq("storage_path", storagePath)
      .like("storage_path", competitorPathPattern(userId));
  } catch (err) {
    console.error("[referenceAsset] delete failed:", err);
  }
}
