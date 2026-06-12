/**
 * Resolve asset_id[] → { [id]: publicUrl } from the assets table.
 *
 * Mirrors the cohort→Meta bridge's resolution (getPublicUrl on storage_path).
 * Used by the generate-all gear to seed new creatives from the images the
 * user already approved (the complete boxes), so the rest match their style —
 * never reaching into the broader asset library on the user's behalf.
 */

export async function resolveAssetUrls(supabase, userId, assetIds) {
  const ids = (Array.isArray(assetIds) ? assetIds : []).filter(
    (id) => typeof id === "string" && id,
  );
  if (ids.length === 0) return {};
  const { data: rows = [] } = await supabase
    .from("assets")
    .select("id, storage_path")
    .eq("user_id", userId)
    .in("id", ids);
  const out = {};
  for (const row of rows || []) {
    const { data: pub } = supabase.storage.from("assets").getPublicUrl(row.storage_path);
    if (pub?.publicUrl) out[row.id] = pub.publicUrl;
  }
  return out;
}
