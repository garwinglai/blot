"use client";

import useSWR from "swr";

// ⚠️ A failure THROWS, so SWR holds it as an error and asks again next time the drawer opens.
// Resolving it as { examples: [] } made SWR keep the empty answer for the whole session.
const fetcher = async (url) => {
  const res = await fetch(url);
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.examples?.length) throw new Error(data.error || "No examples");
  return data;
};

/**
 * Two example facts for one Business Context section, written for this business. Fetched only
 * while the add drawer is open (`kind` set). A good answer is kept for the session so reopening
 * is instant. A failed one is not kept, and the drawer falls back to the section's placeholder.
 */
export function useFactExamples(kind) {
  const { data, isLoading } = useSWR(kind ? `/api/brand-kit/facts/examples?kind=${kind}` : null, fetcher, {
    revalidateOnFocus: false,
    revalidateIfStale: false,
    shouldRetryOnError: false,
  });
  return { examples: data?.examples || [], loading: isLoading };
}
