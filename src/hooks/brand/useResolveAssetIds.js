"use client";

/**
 * "This ad points at an asset — do we have it yet?"
 *
 * ## ⚠️ THE BUG THIS EXISTS FOR: `isLoading` CANNOT ANSWER THAT QUESTION
 *
 * Every site that resolves an ad's `asset_id` against the library used to gate its
 * skeleton on `useAssets().isLoading`, e.g.
 *
 *     const resolving = assetsLoading && !primary && Boolean(value);
 *
 * That is false essentially always, and here is the chain (verified against SWR 2.3.7's
 * own source, not from memory):
 *
 *   1. `useAssets` runs with `revalidateOnFocus: false`, `revalidateOnReconnect: false`
 *      and `dedupingInterval: 60000`. Nothing refetches the library on its own.
 *   2. SWR sets `isLoading` true "if and only if there is no cached data" — its comment,
 *      verbatim, at the guard `if (isUndefined(getCache().data)) initialState.isLoading = true`.
 *      A revalidation over existing data never re-raises it.
 *   3. `WorkspaceShell` mounts `PersistentChatPanel` unconditionally, which calls
 *      `useAssets()`. So the library is fetched once on page load and the cache is warm
 *      for the rest of the session.
 *
 * Therefore, from the second render of a session onward, `isLoading` is false, the
 * skeleton branch is unreachable, and a component that falls through to its empty state
 * tells the owner their ad has no image. Live 2026-09-10: a campaign generated two ads,
 * both with real assets, and every placement preview read "No 1/1 asset — Drop a 1:1 or
 * 4:5 asset on this ad" until the 60s dedupe lapsed or the page was reloaded.
 *
 * ## What replaces it
 *
 * An ad that CARRIES an asset_id we cannot resolve is UNRESOLVED, never EMPTY. Those are
 * different states and only one of them is ever true here. So this hook ignores the
 * fetch's opinion entirely and asks the only question that matters: is there a row for
 * this id?
 *
 * It also self-heals. On seeing an id it cannot resolve it fires exactly one
 * `revalidateAssets()` for that set — which is the same move
 * `AdRegenerationApprovalCard` already makes by hand, under a comment naming this exact
 * failure: "refresh it BEFORE the draft lands, or the box points at an id the editor
 * can't resolve into a picture yet."
 *
 * ## ⚠️ AND IT HAS TO BE ABLE TO GIVE UP
 *
 * `DELETE /api/assets` removes the row and never unbinds the id from
 * `creative_cohort_drafts.creatives[].asset_id`. So a genuinely deleted asset leaves an
 * id that can never resolve, and a skeleton with no exit would spin on it forever.
 * After one refresh and a bounded wait, `missing` goes true — which is a different and
 * more honest thing to render than either a skeleton or "drop an asset here".
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { revalidateAssets } from "./useAssets";

/**
 * How long to keep holding after asking for a refresh before calling the asset gone.
 * Generous: this covers the refetch, not the image generation (which finishes before an
 * asset row exists at all). Bounded so a deleted asset cannot spin.
 */
export const MISSING_AFTER_MS = 10_000;

/**
 * The whole decision, as a pure function: which of these ids has no DRAWABLE row.
 *
 * ⚠️ RESOLVED MEANS "HAS A URL", NOT "HAS A ROW", AND THE DIFFERENCE IS A SECOND BUG.
 * `/api/assets` signs storage paths in batch and sets `url: fullMap.get(path) || null`,
 * so a row whose signing missed comes back present but undrawable. Keying on row
 * identity would call that resolved, and since `hasPreviewableMedia` is
 * `Boolean(asset?.url)` the preview would fall to its empty state permanently — with no
 * refresh ever requested, because we would believe we already had it. Keying on `url`
 * means a half-resolved row is retried like any other miss.
 *
 * Exported so it can be tested for real. A test that restates this logic instead of
 * calling it proves only that the restatement works — which is exactly how the
 * awareness feature stayed green for months while being dead.
 *
 * @param {(string|null|undefined)[]} ids
 * @param {{id?: string, url?: string|null}[]} rawAssets
 * @returns {string[]} the ids with nothing drawable behind them, de-duplicated
 */
export function unresolvedAssetIds(ids, rawAssets) {
  const wanted = Array.from(new Set((ids || []).filter(Boolean)));
  if (!wanted.length) return [];
  const have = new Set();
  for (const a of rawAssets || []) if (a?.id && a?.url) have.add(a.id);
  return wanted.filter((id) => !have.has(id));
}

/**
 * @param {(string|null)[]} ids   asset ids this surface needs, nulls tolerated
 * @param {Object[]} rawAssets    the library rows from useAssets().rawAssets
 * @returns {{ resolving: boolean, missing: boolean, unresolved: string[] }}
 *   `resolving` — hold a skeleton. `missing` — we asked, we waited, it is not there.
 */
export function useResolveAssetIds(ids, rawAssets) {
  // Keyed on a stable primitive, not the array — an array identity changes every
  // render and would re-request the library forever.
  const idKey = (ids || []).filter(Boolean).join(",");
  const unresolved = useMemo(
    () => unresolvedAssetIds(ids, rawAssets),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [idKey, rawAssets],
  );
  const key = unresolved.join(",");

  const askedFor = useRef(new Set());
  const [gaveUp, setGaveUp] = useState(false);

  useEffect(() => {
    if (!key) {
      setGaveUp(false);
      return undefined;
    }
    // One refresh per distinct set of missing ids. Without this guard the effect
    // re-requests the library on every render for as long as anything is unresolved.
    if (!askedFor.current.has(key)) {
      askedFor.current.add(key);
      revalidateAssets();
    }
    // When the rows land, `key` changes and this cleanup cancels the timer, so the
    // give-up only fires for ids that genuinely never arrive.
    const timer = setTimeout(() => setGaveUp(true), MISSING_AFTER_MS);
    return () => clearTimeout(timer);
  }, [key]);

  if (!key) return { resolving: false, missing: false, unresolved: [] };
  return { resolving: !gaveUp, missing: gaveUp, unresolved };
}
