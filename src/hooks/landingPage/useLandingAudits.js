"use client";

import useSWR, { mutate as globalMutate } from "swr";

/**
 * The user's landing-page reads: the history list, and one full report.
 *
 * ⚠️ THE LIST DOES NOT REFETCH ITSELF. The Landing Page panel is persistent — it stays mounted
 * behind whatever else the owner opens — so there is no remount for SWR to revalidate on. Running
 * a new analysis while the panel is open would leave it missing from the history until something
 * else happened to refetch. Every path that CREATES an audit calls refreshLandingAudits().
 * Same reasoning, and the same fix, as the campaigns list.
 */

export const LANDING_AUDITS_KEY = "/api/landing-page/audits";

export function refreshLandingAudits() {
  return globalMutate(LANDING_AUDITS_KEY);
}

/**
 * Read a response body as JSON without assuming it IS JSON. An HTML error page or an empty body
 * otherwise surfaces as "Unexpected token '<'", which hides the status that actually explains it.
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

/** The history list. Light rows — a label, a date, and the counts the dropdown shows. */
export function useLandingAudits() {
  const { data, error, isLoading, mutate } = useSWR(LANDING_AUDITS_KEY, fetcher, {
    revalidateOnFocus: false,
    dedupingInterval: 5000,
  });
  return {
    audits: data?.audits || [],
    retentionDays: data?.retentionDays ?? 30,
    isLoading,
    error,
    mutate,
  };
}

/** One full report, plus the previous read of the same page when there is one. */
export function useLandingAudit(id) {
  const { data, error, isLoading } = useSWR(
    id ? `/api/landing-page/audits/${id}` : null,
    fetcher,
    { revalidateOnFocus: false },
  );
  return { audit: data?.audit || null, previous: data?.previous || null, isLoading, error };
}

/**
 * Run a new analysis. Refreshes the history so the new row is there when the owner looks.
 *
 * `signal` cancels it. ⚠️ AND IT REALLY DOES STOP THE WORK, not just the waiting: Next aborts
 * `request.signal` when the browser drops the connection, and the route passes that down to the
 * vision call. Without that, cancelling would close the tab on a job that kept running and kept
 * charging — a cancel button that only hides the spinner is worse than none.
 */
export async function runLandingAudit({ url, productId, objective, forceFresh }, { signal } = {}) {
  const res = await fetch("/api/landing-page/analyze", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url, productId, objective, forceFresh }),
    signal,
  });
  const body = await readJson(res);
  if (!res.ok) {
    // 402 carries the billing payload the out-of-credits modal reads; pass it through intact
    // rather than flattening it to a message the modal can't act on.
    const err = new Error(body?.message || body?.error || `Request failed (HTTP ${res.status})`);
    err.status = res.status;
    err.body = body;
    throw err;
  }
  await refreshLandingAudits();
  return body?.audit || null;
}

export async function deleteLandingAudit(id) {
  const res = await fetch(`/api/landing-page/audits/${id}`, { method: "DELETE" });
  if (!res.ok) {
    const body = await readJson(res);
    throw new Error(body?.error || `Request failed (HTTP ${res.status})`);
  }
  await refreshLandingAudits();
}
