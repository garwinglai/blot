/**
 * The pictures a landing-page audit was written from, kept as long as the audit is.
 *
 * ⚠️ THE PROBLEM THIS SOLVES: FIRECRAWL'S SCREENSHOT LINKS DIE. They expire within days, and the
 * page viewer re-fetched one on every open — so an audit older than its link showed a list of
 * findings with nothing behind them. "The price is below the fold" is a claim, and a claim the
 * owner cannot check is worth less than no claim at all. The read is kept for 30 days; the evidence
 * has to last as long as the read.
 *
 * ⚠️ THE NORMALIZED RENDER IS STORED, NOT THE RAW CAPTURE. renderFullPage resizes to exactly
 * VIEWPORTS[v].width, which is what makes "section N starts at (N-1) * sectionHeight" exact instead
 * of approximate. Storing the raw capture would leave every crop and every scroll-to-finding a few
 * pixels out, drifting further down the page — worst precisely where the page is longest.
 *
 * ⚠️ EVERY FUNCTION HERE IS BEST-EFFORT AND NONE OF THEM THROW. An upload failure must cost the
 * owner a picture, never the read they paid for; a delete failure must cost us an orphaned blob,
 * never their ability to delete an audit.
 */

import { renderFullPage, VIEWPORT_KEYS } from "./imageBytes";

export const PAGE_SHOTS_BUCKET = "page-shots";

/**
 * Where the free tools put theirs.
 *
 * ⚠️ A SEPARATE BUCKET, NOT A CORNER OF page-shots. That bucket is carved into
 * {user_id}/ folders with RLS on the first path segment, and a free-tool run has
 * no user to name — putting run ids in there would quietly break the one
 * invariant its policies rest on. Same shape, different owner, different bucket.
 */
export const FREE_TOOL_SHOTS_BUCKET = "free-tool-shots";

/**
 * Render both viewports and put them in the bucket.
 *
 * ⚠️ ITS OWN FOLDER, NOT THE AUDIT'S ID. The row does not exist yet — this runs alongside the model
 * call, before the insert, which is what keeps it off the critical path. Uploading first and
 * writing the paths into the insert also means the row is complete the moment it exists, so there
 * is no UPDATE step and no need for an UPDATE policy on a table that deliberately has none.
 *
 * @param {Object} viewports  scraped.viewports — { mobile: { screenshot_url }, desktop: {...} }
 * @param {Object} deps       { supabase, userId }
 * @returns {Promise<Object|null>} { mobile: {path,width,height,section_height,truncated}, desktop } or null
 */
export async function persistPageShots(viewports, { supabase, userId, bucket = PAGE_SHOTS_BUCKET }) {
  if (!viewports || !supabase || !userId) return null;
  const folder = `${userId}/${crypto.randomUUID()}`;

  // Both at once. Each is a download plus a sharp pass, and serialising them would double a wait
  // that currently hides entirely behind the model call.
  const entries = await Promise.all(
    VIEWPORT_KEYS.map(async (viewport) => {
      const url = viewports?.[viewport]?.screenshot_url;
      if (!url) return null;
      const page = await renderFullPage(url, viewport);
      if (!page) return null;

      const path = `${folder}/${viewport}.jpg`;
      const { error } = await supabase.storage
        .from(bucket)
        .upload(path, Buffer.from(page.image), { contentType: "image/jpeg", upsert: false });
      if (error) {
        console.warn(`[pageShots] ${viewport} upload failed:`, error.message);
        return null;
      }
      return [viewport, {
        path,
        width: page.width,
        height: page.height,
        section_height: page.sectionHeight,
        truncated: page.truncated,
      }];
    }),
  ).catch((err) => {
    console.warn("[pageShots] persist failed:", err.message);
    return [];
  });

  const stored = Object.fromEntries(entries.filter(Boolean));
  // An empty object would be indistinguishable from "we tried and got nothing" at every read site.
  // Null says the same thing in the shape the callers already handle.
  return Object.keys(stored).length ? stored : null;
}

/**
 * One stored shot's bytes plus the geometry the caller needs to slice it.
 * Returns { bytes: Buffer, width, height, sectionHeight, truncated } or null.
 */
export async function readPageShot(shotPaths, viewport, { supabase, bucket = PAGE_SHOTS_BUCKET }) {
  const shot = shotPaths?.[viewport];
  if (!shot?.path || !supabase) return null;
  const { data, error } = await supabase.storage.from(bucket).download(shot.path);
  if (error || !data) {
    // Not an error worth shouting about: a blob can be gone while its row survives a failed prune.
    console.warn(`[pageShots] download failed for ${viewport}:`, error?.message || "no data");
    return null;
  }
  return {
    bytes: Buffer.from(await data.arrayBuffer()),
    width: shot.width || null,
    height: shot.height || null,
    sectionHeight: shot.section_height || null,
    truncated: !!shot.truncated,
  };
}

/** Which viewports this audit actually has a picture for, in the canonical order. */
export function storedViewports(shotPaths) {
  return VIEWPORT_KEYS.filter((v) => shotPaths?.[v]?.path);
}

/**
 * Remove the blobs behind one or more audits.
 *
 * ⚠️ THIS IS THE HALF THAT GOES WRONG SILENTLY. Deleting a row is loud when it fails; leaving its
 * pictures behind is not, and storage would simply grow forever with nothing pointing at it. Both
 * delete paths — the single delete and the 30-day prune — call this, and the prune has to SELECT the
 * paths before it deletes the rows, because afterwards there is nothing left to read them from.
 *
 * @param {Array<Object|null>} shotPathsList  each row's shot_paths (nulls and old rows are fine)
 */
export async function deletePageShots(shotPathsList, { supabase, bucket = PAGE_SHOTS_BUCKET }) {
  if (!supabase) return;
  const paths = (shotPathsList || [])
    .flatMap((shots) => VIEWPORT_KEYS.map((v) => shots?.[v]?.path))
    .filter(Boolean);
  if (!paths.length) return;
  const { error } = await supabase.storage.from(bucket).remove(paths);
  // Logged and swallowed. An orphaned image is a cost; a delete the owner cannot complete is a bug.
  if (error) console.warn("[pageShots] blob cleanup failed:", error.message, `(${paths.length} path(s))`);
}
