"use client";

import { createContext, useContext } from "react";

/**
 * Where the ad form's values go, and which of them may change.
 *
 * ⚠️ ONE FORM FOR A DRAFT AD AND A LIVE ONE, AND THIS IS THE ONLY PLACE THEY DIFFER.
 * The Setup tab used to draw its own ad form, which drifted from the draft's in
 * order, labels and sections, so a campaign looked like a different product the
 * moment it launched. Now both render CreativeEditableFields. The draft writes
 * the cohort draft row on a debounce. A live ad writes to Meta, and only after
 * the owner confirms, so it commits when a field is left rather than per key.
 *
 * `locks` is liveEditability's shape ({ AD_FIELDS key: sentence }); absent means
 * nothing is locked. `persist` resolves `{ draft }` for the draft and `{}` for a
 * live ad, and rejects when the save fails or the owner cancels.
 */
export async function persistCohortDraft({ planId, adIndex, rowKey, value }) {
  if (!planId || adIndex == null || !rowKey) return {};
  const res = await fetch(`/api/cohort-drafts/${planId}/rows/${adIndex}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ row_key: rowKey, value }),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body?.error || `PATCH failed (${res.status})`);
  }
  // The caller pushes `draft` into the SWR cache, and only when this response is
  // still the latest — see useFieldSaver's shouldSettleFlush.
  const { draft } = await res.json();
  return { draft };
}

export const DRAFT_SOURCE = {
  live: false,
  locks: null,
  persist: persistCohortDraft,
  commitOnBlur: false,
  onReplaceAsset: null,
};

const AdFormSourceContext = createContext(DRAFT_SOURCE);

export const AdFormSourceProvider = AdFormSourceContext.Provider;

export function useAdFormSource() {
  return useContext(AdFormSourceContext);
}

/** The sentence that says why a field is read-only here, or null when it is editable. */
export function useFieldLock(key) {
  const { locks } = useAdFormSource();
  return (key && locks && locks[key]) || null;
}
