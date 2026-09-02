"use client";

import useSWR, { mutate as globalMutate } from "swr";

/**
 * The owner's competitor research: the history list, and one full report.
 *
 * ⚠️ THE LIST DOES NOT REFETCH ITSELF. The Research panel is persistent — it
 * stays mounted behind whatever else the owner opens — so there is no remount
 * for SWR to revalidate on. Finishing a run while the panel is open would leave
 * it missing from the history until something else happened to refetch. Every
 * path that CREATES a run calls refreshResearchRuns(). Same reasoning, and the
 * same fix, as the landing-page audits list and the campaigns list.
 */

export const RESEARCH_RUNS_KEY = "/api/research/runs";

export function refreshResearchRuns() {
  return globalMutate(RESEARCH_RUNS_KEY);
}

/**
 * Read a response body as JSON without assuming it IS JSON. An HTML error page
 * or an empty body otherwise surfaces as "Unexpected token '<'", which hides the
 * status that actually explains it.
 */
async function readJson(res) {
  const text = await res.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

const fetcher = async (url) => {
  const res = await fetch(url);
  if (!res.ok) {
    const body = await readJson(res);
    throw new Error(body?.error || `Request failed (HTTP ${res.status})`);
  }
  return (await readJson(res)) || {};
};

/** The history list, plus the newest run in full so the panel can paint at once. */
export function useResearchRuns() {
  const { data, error, isLoading, mutate } = useSWR(RESEARCH_RUNS_KEY, fetcher, {
    revalidateOnFocus: false,
    dedupingInterval: 5000,
  });
  return {
    runs: data?.runs || [],
    // The newest run in full, so opening the panel does not need a second round
    // trip to show anything. See the note in the list route.
    latest: data?.latest || null,
    retentionDays: data?.retentionDays ?? 30,
    isLoading,
    error,
    mutate,
  };
}

/** One full report, plus the previous run on the same subject when there is one. */
export function useResearchRun(id) {
  const { data, error, isLoading } = useSWR(
    id ? `/api/research/runs/${id}` : null,
    fetcher,
    { revalidateOnFocus: false },
  );
  return { run: data?.run || null, previous: data?.previous || null, isLoading, error };
}

/**
 * Look a brand name up as an advertiser. Returns candidates for the owner to
 * pick between — never picks one, because the first match is regularly wrong
 * ("Bloom" returns Bloomberg).
 */
export async function lookupCompanies(query, { signal } = {}) {
  const res = await fetch(`/api/research/companies?query=${encodeURIComponent(query)}`, { signal });
  if (!res.ok) {
    const body = await readJson(res);
    throw new Error(body?.error || `Request failed (HTTP ${res.status})`);
  }
  return (await readJson(res))?.companies || [];
}

/**
 * ⚠️ THERE IS NO startResearchRun HERE ON PURPOSE. The run route streams
 * newline-delimited JSON in the house `{type: progress|result|error}` shape, and
 * hooks/useNDJSONStream.js already consumes exactly that for five other
 * surfaces. A second stream reader in this file was written first and deleted:
 * it worked, and it was a private copy of a shared protocol, which is how the
 * two drift. The panel calls useNDJSONStream("/api/research/runs") and reads
 * `result.run`. refreshResearchRuns() is what it calls afterwards so the new run
 * appears in the history.
 */

export async function deleteResearchRun(id) {
  const res = await fetch(`/api/research/runs/${id}`, { method: "DELETE" });
  if (!res.ok) {
    const body = await readJson(res);
    throw new Error(body?.error || `Request failed (HTTP ${res.status})`);
  }
  await refreshResearchRuns();
}
