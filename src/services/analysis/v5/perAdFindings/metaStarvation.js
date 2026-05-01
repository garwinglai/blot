/**
 * v5 Phase F — Per-ad finding: Meta starvation.
 *
 * Reuses Phase D computeSpendShare (master §18 — read-time orphan, no
 * stored column). Per master §10/§12: an ad with spend share < 5% over
 * 3 days is being de-prioritized by Meta's optimizer. Surface this as a
 * per-ad finding so the user can decide whether to kill, refresh, or
 * replace the creative.
 *
 * NOTE: kill_signal (branch 10) fires when starvation + sustained CPA
 * miss + impression floor coincide. This per-ad finding fires earlier on
 * starvation alone — it's an info-level signal, not a kill recommendation.
 *
 * Source: BLOT-V5-ARCHITECTURE.md §10, §12, §18 | confidence: HIGH.
 */

import { computeSpendShare } from "@/services/analysis/computeSpendShare";

export const findingType = "meta_starvation";

const SPEND_SHARE_FLOOR_PCT = 5; // Source: master §10 verbatim | confidence: HIGH
const MIN_IMPRESSIONS = 200;     // Source: master §12 dampener — under 200 imp = noise | confidence: MEDIUM

export function evaluate({ observed } = {}) {
  if (!observed?.perAd?.length || !observed?.adRows?.length) return [];

  const spendShareMap = computeSpendShare({ adRows: observed.adRows, windowDays: 3 });

  return observed.perAd
    .filter((ad) => {
      const share = spendShareMap.get(ad.ad_id);
      if (share == null) return false;
      const imp = Number(ad.impressions || 0);
      return share < SPEND_SHARE_FLOOR_PCT && imp >= MIN_IMPRESSIONS;
    })
    .map((ad) => {
      const share = spendShareMap.get(ad.ad_id);
      return {
        finding_type: findingType,
        ad_id: ad.ad_id,
        severity: "info",
        summary: "Meta is allocating less than 5% of campaign spend to this ad over the last 3 days.",
        trigger_rule: `spend_share=${share.toFixed(1)}% over 3d (floor=${SPEND_SHARE_FLOOR_PCT}%)`,
        recommendation: null,
      };
    });
}
