/**
 * Resolve asset_id[] → signed URL + media type from the assets table.
 *
 * Both buckets are PRIVATE (storage.buckets.public = false), so they must be
 * served via signed URLs — exactly like resolveProductImages and the cohort→Meta
 * bridge (createSignedUrls). getPublicUrl on a private bucket returns a URL that
 * 404s with "Bucket not found", which silently broke every consumer: the creative
 * seed images couldn't be downloaded by Fal (image gen failed) and the vision
 * describe pass couldn't read them.
 *
 * BUCKET SPLIT: images live in `assets`, videos in `videos` (see api/assets/route
 * + video-finalize). Signing a video's path against `assets` fails per-item, so a
 * video used to resolve to NO url at all — the ad then silently vanished from the
 * Meta push instead of erroring. Group by file_type and sign against each bucket.
 *
 * MEDIA TYPE: resolveAssetMedia carries mime_type/file_type through so callers can
 * branch on video-vs-image. Without it the signal dies here and a video flows into
 * image-only paths (the vision read, the /adimages upload). resolveAssetUrls is
 * the id→url view for callers that only need a URL.
 */

// One-year signed URLs, matching resolveProductImages / buildBrandKit / the bridge.
const SIGNED_URL_TTL_SECONDS = 31536000;

async function signBatch(supabase, bucket, paths) {
  const unique = [...new Set(paths.filter(Boolean))];
  if (unique.length === 0) return new Map();
  const { data, error } = await supabase.storage
    .from(bucket)
    .createSignedUrls(unique, SIGNED_URL_TTL_SECONDS);
  if (error) {
    console.warn(`[resolveAssetMedia] createSignedUrls(${bucket}) failed:`, error.message);
    return new Map();
  }
  // createSignedUrls preserves input order — align by index back to the path.
  const map = new Map();
  (data || []).forEach((row, i) => {
    if (row?.signedUrl && !row.error) map.set(unique[i], row.signedUrl);
  });
  return map;
}

const isVideoRow = (r) => r?.file_type === "video" || !!r?.mime_type?.startsWith("video/");

/**
 * @returns {Promise<Record<string, {url, mimeType, fileType, isVideo}>>}
 */
export async function resolveAssetMedia(supabase, userId, assetIds) {
  const ids = (Array.isArray(assetIds) ? assetIds : []).filter(
    (id) => typeof id === "string" && id,
  );
  if (ids.length === 0) return {};
  const { data: rows = [] } = await supabase
    .from("assets")
    .select("id, storage_path, mime_type, file_type")
    .eq("user_id", userId)
    .in("id", ids);

  const withPaths = (rows || []).filter((r) => r?.storage_path);
  if (withPaths.length === 0) return {};
  const [images, videos] = await Promise.all([
    signBatch(supabase, "assets", withPaths.filter((r) => !isVideoRow(r)).map((r) => r.storage_path)),
    signBatch(supabase, "videos", withPaths.filter(isVideoRow).map((r) => r.storage_path)),
  ]);

  const out = {};
  for (const row of withPaths) {
    const isVideo = isVideoRow(row);
    const url = (isVideo ? videos : images).get(row.storage_path);
    if (!url) continue;
    out[row.id] = { url, mimeType: row.mime_type || null, fileType: row.file_type || null, isVideo };
  }
  return out;
}

/** id → signed URL. Back-compat view over resolveAssetMedia. */
export async function resolveAssetUrls(supabase, userId, assetIds) {
  const media = await resolveAssetMedia(supabase, userId, assetIds);
  return Object.fromEntries(Object.entries(media).map(([id, m]) => [id, m.url]));
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Resolve asset identifiers to canonical asset UUIDs. The LLM sometimes
 * references a shared asset by its `#`-mention FILENAME (e.g. "reel_x.mp4")
 * instead of its UUID — notably for videos, which (unlike images) carry no
 * `[asset <uuid>]` annotation, so the model's only handle is the filename the
 * user typed. Left unresolved, the bind + build can't find the asset and the box
 * generates an image over it.
 *
 * For each input id: a UUID that names a real row passes through unchanged;
 * anything else is matched against `assets.file_name` for this user. Returns
 * { inputId → uuid } only for ids that resolved (unmatched ids are omitted).
 *
 * ⚠️⚠️ A WELL-FORMED UUID IS NOT A REAL ONE. This used to pass any uuid-shaped
 * string straight through with no lookup, which made it a format checker rather
 * than a resolver — an id that matched no row was declared resolved, and the
 * caller's own "I couldn't find that image" path could never fire. Uploads are
 * stored at `<user>/<timestamp>_<randomUUID>.<ext>` and that randomUUID is NOT
 * the row's id, so a model reading the signed URL it was handed emits a
 * perfectly-formed UUID belonging to nothing. Seen live 2026-08-13: a drop_in
 * bound to 7b6d331d… (the filename's randomUUID) instead of 7b0d718d… (the row);
 * the build resolved no URL, fell through to "generate", and replaced the user's
 * own finished ad with an invented one without a word. Every id is now checked
 * against the table, and an id that exists only inside a storage path is
 * recovered from it rather than dropped.
 */
export async function resolveAssetIdAliases(supabase, userId, ids) {
  const list = [...new Set((Array.isArray(ids) ? ids : []).filter((x) => typeof x === "string" && x))];
  if (list.length === 0) return {};
  const out = {};
  const uuids = [];
  const fileNames = [];
  for (const id of list) (UUID_RE.test(id) ? uuids : fileNames).push(id);

  if (uuids.length > 0) {
    const { data: idRows = [] } = await supabase
      .from("assets")
      .select("id")
      .eq("user_id", userId)
      .in("id", uuids);
    const real = new Set((idRows || []).map((r) => r?.id).filter(Boolean));
    for (const id of uuids) if (real.has(id)) out[id] = id;
    // The URL-derived case. A UUID is hex + dashes only, so it carries no LIKE
    // wildcard and is safe to interpolate. One query per orphan, and orphans are
    // rare — the common path is the `in` above matching everything.
    for (const id of uuids) {
      if (real.has(id)) continue;
      const { data: pathRows } = await supabase
        .from("assets")
        .select("id")
        .eq("user_id", userId)
        .like("storage_path", `%${id}%`)
        .limit(1);
      const recovered = Array.isArray(pathRows) ? pathRows[0]?.id : pathRows?.id;
      if (recovered) out[id] = recovered;
    }
  }

  if (fileNames.length > 0) {
    const { data: rows = [] } = await supabase
      .from("assets")
      .select("id, file_name")
      .eq("user_id", userId)
      .in("file_name", fileNames);
    const idByName = {};
    for (const r of rows || []) if (r?.file_name) idByName[r.file_name] = r.id;
    for (const name of fileNames) if (idByName[name]) out[name] = idByName[name];
  }
  return out;
}
