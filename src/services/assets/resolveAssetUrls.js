/**
 * Resolve asset_id[] → { [id]: signedUrl } from the assets table.
 *
 * The `assets` bucket is PRIVATE (storage.buckets.public = false), so it must be
 * served via signed URLs — exactly like resolveProductImages and the cohort→Meta
 * bridge (createSignedUrls). getPublicUrl on a private bucket returns a URL that
 * 404s with "Bucket not found", which silently broke every consumer: the creative
 * seed images couldn't be downloaded by Fal (image gen failed) and the vision
 * describe pass couldn't read them. Used by the generate-all gear to seed new
 * creatives from images the user already approved, and by the creative-phase
 * context loader to describe shared images.
 */

// One-year signed URLs, matching resolveProductImages / buildBrandKit / the bridge.
const SIGNED_URL_TTL_SECONDS = 31536000;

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
  const withPaths = (rows || []).filter((r) => r?.storage_path);
  const paths = withPaths.map((r) => r.storage_path);
  if (paths.length === 0) return {};

  const { data: signed = [], error } = await supabase.storage
    .from("assets")
    .createSignedUrls(paths, SIGNED_URL_TTL_SECONDS);
  if (error) {
    console.warn("[resolveAssetUrls] createSignedUrls failed:", error.message);
    return {};
  }
  // createSignedUrls preserves input order — align by index back to asset id.
  const out = {};
  (signed || []).forEach((s, i) => {
    if (s?.signedUrl && !s.error) out[withPaths[i].id] = s.signedUrl;
  });
  return out;
}
