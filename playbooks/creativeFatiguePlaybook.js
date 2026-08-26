/**
 * Creative fatigue playbook — frequency, CTR decline, CPA increase thresholds.
 *
 * Sources:
 * - Benly.ai (2026): Frequency fatigue thresholds
 * - Search Engine Land (2026): Frequency benchmarks for prospecting vs retargeting
 * - Pixel Panda (2026): CTR decline thresholds for creative refresh
 * - Advisible (2026): CPA increase as fatigue signal
 */

export const PLAYBOOK_META = {
  summary: "When an ad has been shown so often it stops working. Watches how many times the same person sees it and whether the click rate is sliding, and calls it early rather than waiting for cost per sale to spike.",
  usedFor: "Runs during campaign analysis and behind the Things to watch list on the home screen, so a tired ad gets flagged before it quietly burns money.",
  lastReviewed: "2026-03-27",
  nextReviewDue: "2026-06-27",
  sources: [
    { name: "Benly.ai", url: "https://benly.ai/blog/ad-frequency", accessed: "2026-03-27" },
    { name: "Search Engine Land", url: "https://searchengineland.com/facebook-ad-frequency", accessed: "2026-03-27" },
    { name: "Pixel Panda", url: "https://pixelpanda.co/creative-fatigue", accessed: "2026-03-27" },
    { name: "Advisible", url: "https://advisible.com/blog/creative-fatigue-signals", accessed: "2026-03-27" },
  ],
  valuesToVerify: ["FATIGUE_THRESHOLDS"],
};

// Meta uses CPA-based fatigue detection internally: "Creative Limited" when CPA exceeds
// historical avg, "Creative Fatigue" at 2x historical (Meta Help 1346816142327858).
// Our frequency-based approach catches fatigue earlier — intentional for SMB budgets.
// Sources: Meta Help 1346816142327858, Sagum (sagum.com/2026/03/15/optimal-ad-frequency-meta-ads/),
// Search Engine Land (searchengineland.com/dying-ads-creative-fatigue-463690)
export const FATIGUE_THRESHOLDS = {
  FREQ_PROSPECTING: 3.0,       // Frequency > 3.0 for prospecting = fatigue (industry consensus, Sagum 2026)
  FREQ_RETARGETING: 5.0,       // Frequency > 5.0 for retargeting = fatigue (industry consensus)
  CTR_DECLINE_EARLY_PCT: 10,   // CTR decline > 10% in 1 week = early warning
  CTR_DECLINE_CRITICAL_PCT: 20, // CTR decline > 20% in 2 weeks = critical
  CTR_DECLINE_EARLY_WEEKS: 1,
  CTR_DECLINE_CRITICAL_WEEKS: 2,
  CPA_INCREASE_PCT: 15,        // CPA increase > 15% = fatigue signal (more sensitive than Meta's 2x threshold)
};

/**
 * Detect frequency-based fatigue.
 * @param {number} frequency
 * @param {boolean} isRetargeting
 * @returns {"ok"|"watch"|"critical"}
 */
export function detectFrequencyFatigue(frequency, isRetargeting = false) {
  if (frequency == null || frequency <= 0) return "ok";
  const threshold = isRetargeting
    ? FATIGUE_THRESHOLDS.FREQ_RETARGETING
    : FATIGUE_THRESHOLDS.FREQ_PROSPECTING;
  return frequency >= threshold ? "watch" : "ok";
}

/**
 * Detect CTR decline severity over a time span.
 * @param {number} currentCTR - Current CTR percentage
 * @param {number} previousCTR - Previous CTR percentage
 * @param {number} weekSpan - Number of weeks between measurements
 * @returns {"ok"|"early"|"critical"}
 */
export function detectCTRDecline(currentCTR, previousCTR, weekSpan = 1) {
  if (!previousCTR || previousCTR <= 0 || currentCTR == null) return "ok";
  const declinePct = ((previousCTR - currentCTR) / previousCTR) * 100;
  if (declinePct <= 0) return "ok"; // CTR improved
  if (weekSpan >= 2 && declinePct > FATIGUE_THRESHOLDS.CTR_DECLINE_CRITICAL_PCT) return "critical";
  if (declinePct > FATIGUE_THRESHOLDS.CTR_DECLINE_EARLY_PCT) return "early";
  return "ok";
}
