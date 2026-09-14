"use client";

import useSWR from "swr";
import { useCallback } from "react";

/**
 * The pre-signup onboarding session.
 *
 * ⚠️ No lead id or token lives in this hook. The row is addressed by an httpOnly
 * cookie the browser attaches itself, which keeps the id out of URLs, log lines,
 * and Referer headers.
 *
 * ⚠️ Responses are already redacted. leadStore.publicLead strips the findings
 * from an unclaimed audit server-side, so the client has nothing to hide.
 */

const fetchLead = async () => {
  const res = await fetch("/api/onboarding/lead");
  if (!res.ok) throw new Error("Failed to load your session");
  const data = await res.json();
  return data.lead;
};

/**
 * @param {Object} [opts]
 * @param {Object|null} [opts.initialLead] the lead the SERVER already read from
 *   the cookie, handed down by app/start/page.jsx. It becomes SWR's fallback, so
 *   the first render is the real answer instead of a spinner. Already redacted
 *   by publicLead — see the note on this file.
 */
export function useLead({ initialLead } = {}) {
  const { data: lead, isLoading, mutate } = useSWR("onboarding-lead", fetchLead, {
    /**
     * ⚠️ `fallbackData` skips the loading screen, and `undefined` differs from
     * `null` here. SWR treats undefined as "no fallback, go and load". null is a
     * real answer, "this visitor has no lead", and is the common case.
     */
    fallbackData: initialLead === undefined ? undefined : initialLead,
    revalidateOnFocus: false,
    // The analysis writes to this row from a stream the hook knows nothing
    // about, so a stale read here would show an empty panel beside a finished
    // checklist. Callers refresh explicitly instead.
    dedupingInterval: 2000,
  });

  /** Step 1. Creates the row (or re-answers it) and sets the cookie. */
  const startLead = useCallback(async ({ email, websiteUrl }) => {
    const res = await fetch("/api/onboarding/lead", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, websiteUrl }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      // ⚠️ The status is returned so the caller can tell bad input (a message
      // under the field) from a server failure, which must not strand someone
      // creating an account. See the fallback in LeadFlow.handleStart.
      return { error: data.error || "Something went wrong. Try again.", status: res.status };
    }
    /**
     * ⚠️ A 200 is not always a lead. When the address already has an account
     * the route answers `{accountExists, provider}` with no row. Writing
     * `data.lead` into the cache would set it to undefined and reset the flow to
     * a blank step one, so this returns before the cache write.
     */
    if (data.accountExists) return { accountExists: true, provider: data.provider };

    /**
     * ⚠️ Also a 200 with no lead, same cache reason. The website already belongs
     * to an account, so no row is written and nothing is crawled. The caller's
     * only way forward is the contact form.
     */
    if (data.websiteHasAccount) return { websiteHasAccount: true, websiteUrl: data.websiteUrl };

    await mutate(data.lead, false);
    return { lead: data.lead, resumed: Boolean(data.resumed) };
  }, [mutate]);

  /** The cheap "is this your website?" read. */
  const identify = useCallback(async () => {
    const res = await fetch("/api/onboarding/identify", { method: "POST" });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return { error: data.error || "I couldn't open that address." };
    /**
     * ⚠️ A 200 is not always a lead. When the address already has an account
     * the route answers `{accountExists, provider}` with no row. Writing
     * `data.lead` into the cache would set it to undefined and reset the flow to
     * a blank step one, so this returns before the cache write.
     */
    if (data.accountExists) return { accountExists: true, provider: data.provider };

    await mutate(data.lead, false);
    return { lead: data.lead, resumed: Boolean(data.resumed) };
  }, [mutate]);

  /**
   * Optimistic, because every caller is a tap the visitor expects to land
   * instantly — a survey answer, a stage change. The server owns the whitelist,
   * so a rejected key simply does not persist; it never corrupts the row.
   */
  const patchLead = useCallback(async (patch) => {
    await mutate(async (current) => {
      const res = await fetch("/api/onboarding/lead", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      const data = await res.json().catch(() => ({}));
      return res.ok ? data.lead : current;
    }, { optimisticData: (current) => ({ ...current, ...patch }), revalidate: false });
  }, [mutate]);

  /**
   * ⚠️ `isLoading` alone is not "no answer yet". SWR does not count
   * `fallbackData` as loaded, so it stays true through the first revalidation
   * even when the server already handed over the real answer. A spinner keyed on
   * it would cover the server-rendered /start form. `undefined` is the real
   * "no answer yet". null means this visitor has no lead.
   */
  return {
    lead,
    loading: isLoading && lead === undefined,
    startLead,
    identify,
    patchLead,
    refresh: mutate,
  };
}
