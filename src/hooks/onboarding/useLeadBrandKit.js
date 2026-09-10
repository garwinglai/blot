"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  FEEDSTOCK_KEYS,
  businessPatch,
  leadBusiness,
  leadFeedstock,
} from "@/lib/onboarding/leadBrandShape";

/**
 * The lead's brand read, wearing useBrandKit's clothes.
 *
 * ⚠️ THIS EXISTS SO THE PANEL AT /start CAN REUSE THE REAL TABS. BusinessTab,
 * VoiceTab and AvatarTab take a `brandKit` PROP and are otherwise pure — they
 * call no hooks of their own — so anything with the same shape drives them. That
 * turns "build a read-only preview of a brand kit" into a hook, and means the
 * pre-signup view and the signed-in view can never drift into showing different
 * fields or wording the same field differently.
 *
 * ⚠️ IT IS A PREVIEW AGAIN, AND THAT IS A REVERSAL. It shipped editable, on the
 * reasoning that someone watching Blot call their business the wrong thing with
 * no way to fix it has learned something worse than if it had never guessed.
 * Owner's call 2026-09-10: not before signup. What /start is for is showing a
 * stranger what Blot found; a screen full of live form fields asks them to do
 * work for an account they have not opened, and it puts a text box that writes
 * to our database in front of anyone on the internet. The panel says where the
 * editing happens instead.
 *
 * ⚠️ THE WRITE PATH STILL EXISTS AND IS DELIBERATELY LEFT INTACT. `queue`,
 * `flush` and the overlay below are untouched, and passing `readOnly: false`
 * brings the whole thing back. Only the updaters this returns are swapped for
 * no-ops. Deleting the machinery would make turning it back on a rebuild
 * rather than a flag.
 *
 * ⚠️ AND THE NO-OPS ARE NOT THE SECURITY BOUNDARY. They stop this component
 * writing; the route is what stops a script writing. Same rule as
 * ReadOnlyFields, which handles the other half — what the fields LOOK like.
 *
 * ⚠️ THE OVERLAY IS NEVER CLEARED. What the visitor typed stays on screen for
 * the session, and the server copy converges underneath it. Clearing it on a
 * successful save hands control back to SWR's cache, which is a round trip
 * behind — and the visible symptom is a textarea flashing back to the old
 * sentence a beat after you stop typing.
 *
 * The mapping itself lives in lib/onboarding/leadBrandShape.js, pure and tested:
 * a renamed key on either side produces an empty FIELD rather than an error, and
 * an empty field on this panel reads as "Blot found nothing about my business".
 */

const DEBOUNCE_MS = 700;

export function useLeadBrandKit({ lead, patchLead, readOnly = false }) {
  const [overlay, setOverlay] = useState({ analysis: {}, feedstock: {} });
  const [saveStatus, setSaveStatus] = useState("saved");
  const pendingRef = useRef({ analysis: {}, feedstock: {} });
  const timerRef = useRef(null);

  useEffect(() => () => clearTimeout(timerRef.current), []);

  const brand = lead?.brand;
  const analysis = useMemo(
    () => ({ ...(brand?.analysis || {}), ...overlay.analysis }),
    [brand?.analysis, overlay.analysis],
  );
  const feedstock = useMemo(
    () => leadFeedstock({ ...(brand?.feedstock || {}), ...overlay.feedstock }),
    [brand?.feedstock, overlay.feedstock],
  );

  const flush = useCallback(async () => {
    const pending = pendingRef.current;
    pendingRef.current = { analysis: {}, feedstock: {} };

    const body = {};
    if (Object.keys(pending.analysis).length) body.brandAnalysis = pending.analysis;
    if (Object.keys(pending.feedstock).length) body.brandFeedstock = pending.feedstock;
    if (!Object.keys(body).length) return;

    try {
      await patchLead(body);
      setSaveStatus("saved");
    } catch {
      setSaveStatus("error");
    }
  }, [patchLead]);

  // Debounced, because every field here is a text input and a write per
  // keystroke is a write per keystroke.
  const queue = useCallback((section, patch) => {
    pendingRef.current[section] = { ...pendingRef.current[section], ...patch };
    setOverlay((prev) => ({ ...prev, [section]: { ...prev[section], ...patch } }));
    setSaveStatus("saving");
    clearTimeout(timerRef.current);
    timerRef.current = setTimeout(flush, DEBOUNCE_MS);
  }, [flush]);

  const noop = useCallback(() => {}, []);

  const setFeedstock = useCallback(
    (field) => (value) => queue("feedstock", { [FEEDSTOCK_KEYS[field]]: value }),
    [queue],
  );

  const feedstockSetter = (field) => (readOnly ? noop : setFeedstock(field));

  /**
   * ⚠️ WITHHELD IS NOT THE SAME AS MISSING, AND CONFLATING THEM PUT A LIE ON
   * SCREEN. leadStore.toPublicBrand empties `pain_points` and `use_cases` before
   * the row reaches the browser, because they are what signing up buys. Every
   * consumer that asks "is this array empty?" then concludes Blot found nothing
   * — and ScrapeGapsBanner said exactly that, in a banner sitting directly above
   * a lock reading "PAIN POINTS 6 · USE CASES 7".
   *
   * The counts are already on the row for the lock, so the answer is here too.
   * Anything that reasons about emptiness can check this first.
   */
  const withheld = [
    ...(lead?.brand?.feedstock?.locked_pain_points > 0 ? ["painPoints"] : []),
    ...(lead?.brand?.feedstock?.locked_use_cases > 0 ? ["useCases"] : []),
  ];

  return {
    withheld,
    loading: !lead,
    error: null,
    saveStatus,

    // ⚠️ `saveStatus` STAYS "saved" IN READ-ONLY, which is true — there is
    // nothing to save — and is what keeps a "Saving..." indicator from
    // appearing on a panel that never writes.
    business: useMemo(() => leadBusiness(analysis, lead), [analysis, lead]),
    updateBusiness: useCallback(
      (next) => (readOnly ? undefined : queue("analysis", businessPatch(next))),
      [queue, readOnly],
    ),

    painPoints: feedstock.painPoints,
    updatePainPoints: feedstockSetter("painPoints"),
    useCases: feedstock.useCases,
    updateUseCases: feedstockSetter("useCases"),
    positioningNotes: feedstock.positioningNotes,
    updatePositioningNotes: feedstockSetter("positioningNotes"),
    brandVoiceExamples: feedstock.brandVoiceExamples,
    updateBrandVoiceExamples: feedstockSetter("brandVoiceExamples"),

    // Compliance needs an ad account to mean anything, so it is a signed-in
    // concern. Present and empty so VoiceTab renders without a guard.
    restrictedTopics: [],
    updateRestrictedTopics: () => {},

    // Read by ScrapeGapsBanner's "brand" scope, which this panel does not
    // render. Present so the shape is complete rather than subtly partial.
    voice: analysis.brand_voice || [],
    colors: analysis.colors || [],
  };
}
