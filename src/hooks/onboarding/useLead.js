"use client";

import useSWR from "swr";
import { useCallback } from "react";

/**
 * The pre-signup onboarding session.
 *
 * ⚠️ THERE IS NO ID IN HERE AND THERE MUST NOT BE. The row is addressed by an
 * httpOnly cookie the browser attaches on its own, so this hook never holds,
 * passes, or even sees the token. That is what stops a lead id from leaking into
 * a URL, a log line, or a Referer header on the way out to Google.
 *
 * ⚠️ WHAT COMES BACK IS ALREADY REDACTED. leadStore.publicLead strips the
 * findings out of an unclaimed audit server-side. Nothing on the client has to
 * remember to hide them, and nothing on the client CAN reveal them.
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
     * ⚠️ `fallbackData` IS WHAT REMOVES THE LOADING SCREEN, and `undefined` is
     * deliberately different from `null` here. SWR treats undefined as "no
     * fallback, go and load"; null is a real answer meaning "this visitor has no
     * lead", which is the common case and the one the spinner was wasting a
     * round trip on. Passing null through is the whole optimisation.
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
      // ⚠️ THE STATUS RIDES BACK, because the caller has to tell "you typed
      // something we cannot use" from "our side is broken". The first is a
      // sentence under the field; the second must not strand someone who came
      // here to create an account. See the fallback in LeadFlow.handleStart.
      return { error: data.error || "Something went wrong. Try again.", status: res.status };
    }
    /**
     * ⚠️ A 200 HERE IS NOT ALWAYS A LEAD. When the address already has an
     * account the route answers `{accountExists, provider}` and no row —
     * writing `data.lead` into the cache then would set it to undefined and
     * knock the flow back to a blank step one. Returned untouched for the
     * caller to render as a different door.
     */
    if (data.accountExists) return { accountExists: true, provider: data.provider };

    /**
     * ⚠️ ALSO A 200 WITH NO LEAD, for the same cache reason as accountExists
     * above. The website is already somebody's, so no row is ever written for
     * this attempt and nothing is crawled. There is no override: the caller's
     * only forward door is the contact form.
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
     * ⚠️ A 200 HERE IS NOT ALWAYS A LEAD. When the address already has an
     * account the route answers `{accountExists, provider}` and no row —
     * writing `data.lead` into the cache then would set it to undefined and
     * knock the flow back to a blank step one. Returned untouched for the
     * caller to render as a different door.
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
   * ⚠️ `isLoading` ALONE IS NOT THE ANSWER, AND THIS IS THE TRAP THAT MADE THE
   * SERVER-SIDE READ LOOK LIKE IT HAD NOT WORKED. SWR defines `isLoading` as
   * "there is a request in flight and no LOADED data", and `fallbackData` does
   * not count as loaded — so it stays true through the first revalidation even
   * when we already handed the hook the real answer. Keying the spinner on it
   * meant /start still server-rendered a spinner with the form underneath it.
   *
   * What the caller actually wants to know is "do I have an answer yet", and
   * `undefined` is that question: null is a real answer meaning this visitor has
   * no lead, which is the common case and the one worth not waiting for.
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
