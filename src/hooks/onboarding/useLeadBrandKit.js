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
 * ⚠️ AND IT IS EDITABLE, NOT A PREVIEW. Someone watching Blot call their
 * business the wrong thing, with no way to fix it, has learned something worse
 * about the product than if it had never guessed. Corrections go to the lead row
 * and ride into the account at claim, so the first thing they do after signing
 * up is not retyping what they already fixed.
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

export function useLeadBrandKit({ lead, patchLead }) {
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

  const setFeedstock = useCallback(
    (field) => (value) => queue("feedstock", { [FEEDSTOCK_KEYS[field]]: value }),
    [queue],
  );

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

    business: useMemo(() => leadBusiness(analysis, lead), [analysis, lead]),
    updateBusiness: useCallback((next) => queue("analysis", businessPatch(next)), [queue]),

    painPoints: feedstock.painPoints,
    updatePainPoints: setFeedstock("painPoints"),
    useCases: feedstock.useCases,
    updateUseCases: setFeedstock("useCases"),
    positioningNotes: feedstock.positioningNotes,
    updatePositioningNotes: setFeedstock("positioningNotes"),
    brandVoiceExamples: feedstock.brandVoiceExamples,
    updateBrandVoiceExamples: setFeedstock("brandVoiceExamples"),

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
