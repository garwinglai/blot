"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Whether an ad's picture is still on its way to the editor, and the one refetch that brings it.
 *
 * ⚠️ AN AD WITH A PICTURE SHOWED "+ Asset" (dogfood 2026-10-30). The ad's asset_id comes from the
 * draft, the picture rows from the asset library, which is cached (useAssets dedupes for 60s). A
 * picture made after that read had an id and no row, so the field said the ad had no image while
 * the button beside it said "Change". The library is read again once per missing id; until it
 * answers the field shows the loading skeleton, and an id still missing after it is truly gone.
 */

/** "loading" while the row may still arrive, "ready" when it is here or no id is set. Pure. */
export function assetRowState({ assetId, present, libraryLoading, refetched }) {
  if (!assetId || present) return "ready";
  if (libraryLoading || !refetched) return "loading";
  return "missing";
}

/** @returns {boolean} true while the ad's picture row is being fetched */
export function useAssetRowFetch(assetId, { present, libraryLoading, refetch }) {
  const asked = useRef(new Set());
  const [refetched, setRefetched] = useState(() => new Set());
  useEffect(() => {
    if (!assetId || present || libraryLoading || asked.current.has(assetId)) return;
    asked.current.add(assetId);
    // Never branch on what mutate() resolves to (reference_swr_mutate_return_trap): the rows
    // arrive through the hook, and this only marks the read as done.
    Promise.resolve(refetch?.()).catch(() => {}).finally(() => setRefetched((s) => new Set(s).add(assetId)));
  }, [assetId, present, libraryLoading, refetch]);
  return assetRowState({ assetId, present, libraryLoading, refetched: refetched.has(assetId) }) === "loading";
}
