import { deriveStatus } from "@/lib/ads/cohortDraft/cohortDraftShape";

/**
 * The ads the running build still owes, as a Set of ad_index.
 *
 * The build works exactly the boxes that are not `complete` (buildCohortCreatives
 * filters on deriveStatus), and it binds every field of an ad in one write, so a
 * box flips to complete the moment its creative lands. Reading the same test here
 * means a row stops spinning on the poll that brings its ad in, rather than when
 * the whole batch ends.
 *
 * ⚠️ Content, not `generation_progress.completed`. The count says how many are
 * done, not which: the pool builds several boxes at once and they land in any
 * order, so an ordinal read would spin a finished ad and tick a pending one.
 *
 * `ad_index ?? 0` mirrors buildCompleteness, which is what the tree rows key on.
 */
export function generatingAdIndexes(creatives, generating) {
  if (!generating || !Array.isArray(creatives)) return new Set();
  return new Set(
    creatives
      .filter((c) => c && deriveStatus(c) !== "complete")
      .map((c) => c.ad_index ?? 0),
  );
}
