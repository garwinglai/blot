"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  FEEDSTOCK_KEYS,
  businessPatch,
  leadBusiness,
  leadFeedstock,
  leadScrapeInput,
} from "@/lib/onboarding/leadBrandShape";
import { scrapeGapsFrom } from "@/lib/brand/scrapeGaps";

/**
 * The lead's brand read, wearing useBrandKit's clothes.
 *
 * This lets the /start panel reuse the real tabs. BusinessTab, VoiceTab and
 * AvatarTab take a `brandKit` prop and call no hooks of their own, so anything
 * with the same shape drives them, and the pre-signup and signed-in views cannot
 * drift apart.
 *
 * The /start panel passes `readOnly: true`: before signup it shows what Blot
 * found and does not ask a stranger to edit. The write path (`queue`, `flush`,
 * the overlay) stays intact so `readOnly: false` turns editing back on. Only the
 * returned updaters become no-ops.
 *
 * ⚠️ The no-ops are not the security boundary. They stop this component writing.
 * The route is what stops a script writing.
 *
 * ⚠️ The overlay is never cleared. Clearing it on a successful save hands control
 * back to SWR's cache, which is a round trip behind, and a textarea flashes back
 * to the old text a beat after typing stops.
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
   * ⚠️ Withheld is not missing. leadStore.toPublicBrand empties `pain_points`
   * and `use_cases` before the row reaches the browser, because signing up
   * unlocks them. An empty array there does not mean Blot found nothing.
   * Anything that reasons about emptiness checks this list first.
   */
  const withheld = useMemo(
    () => [
      ...(brand?.feedstock?.locked_pain_points > 0 ? ["painPoints"] : []),
      ...(brand?.feedstock?.locked_use_cases > 0 ? ["useCases"] : []),
    ],
    [brand?.feedstock],
  );

  /**
   * What the crawl came back without, read off the STORED brand rather than
   * the overlay the fields render. This panel is the moment after the crawl,
   * so the reading is honest here — but a visitor who clears a box should not
   * then be told Blot never found it.
   */
  const scrapeGaps = useMemo(
    () => scrapeGapsFrom(leadScrapeInput(brand), {
      withheld,
      // ⚠️ Our failure, not theirs. See DERIVED_COLUMNS in scrapeGaps.
      derivationFailed: Boolean(brand?.feedstock?.derivation_failed),
    }),
    [brand, withheld],
  );

  return {
    withheld,
    scrapeGaps,
    loading: !lead,
    error: null,
    saveStatus,

    // `saveStatus` stays "saved" in read-only, which keeps a "Saving..."
    // indicator off a panel that never writes.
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
