/**
 * v5 Phase F — Per-stage unmeasured dispatch from EMQ + connection prereqs.
 *
 * Master §5: "Three states per stage: pass / fail / insufficient_signal
 *             (when prereqs fail)."
 * Master §17: when EMQ for an event drops below threshold, the corresponding
 *             funnel stage flips to `unmeasured` so branches don't fire false
 *             positives on a metric the platform isn't tracking reliably.
 *
 * Reads pixel_health_snapshots latest row (Phase D wrote it weekly via
 * sync-pixel-health). When the snapshot is missing, stale (>14d), or any
 * `requires` entry fails, the stage state becomes "unmeasured" with a
 * plain-language reason consumed by FunnelBandRow.unmeasuredReason.
 *
 * Pure function — no DB read, no side effects. Caller passes pixelHealth +
 * shopifyConnected. Branches receive the resulting per-stage state map and
 * skip evaluation on unmeasured stages.
 *
 * Source: BLOT-V5-ARCHITECTURE.md §5, §17, §24 risk #5 | confidence: HIGH.
 */

import { STAGE_REQUIRES } from "@/lib/ads/plan/v5/funnelTaxonomy.constants";

// Source: master §17 — snapshot stale gate | confidence: MEDIUM (pixel-health weekly cron interval)
const PIXEL_SNAPSHOT_STALE_DAYS = 14;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

// Source: master §5 prereq table → required EMQ thresholds | confidence: HIGH
const EMQ_REQUIREMENTS = {
  "pixel_emq_pageview_>=4": { event: "PageView", min: 4 },
  "pixel_emq_atc_>=5":      { event: "AddToCart", min: 5 },
  "pixel_emq_purchase_>=6": { event: "Purchase", min: 6 },
};

function snapshotIsStale(snapshot, now) {
  if (!snapshot?.snapshot_date) return true;
  const snapMs = new Date(snapshot.snapshot_date).getTime();
  return (now - snapMs) > PIXEL_SNAPSHOT_STALE_DAYS * MS_PER_DAY;
}

function checkRequirement(req, { pixelHealth, shopifyConnected }) {
  if (req === "pixel_installed") {
    if (!pixelHealth) return { ok: false, reason: "Pixel not connected" };
    return { ok: true };
  }
  if (req === "shopify_or_woo_connected") {
    if (!shopifyConnected) return { ok: false, reason: "Connect Shopify to track add-to-cart" };
    return { ok: true };
  }
  if (req === "capi_recommended") {
    return { ok: true }; // Soft prereq — not a gate; Phase F surfaces a separate observability finding
  }
  const emq = EMQ_REQUIREMENTS[req];
  if (emq) {
    const score = pixelHealth?.emq_scores?.[emq.event];
    if (score == null) return { ok: false, reason: `${emq.event} pixel score not yet measured` };
    if (score < emq.min) return { ok: false, reason: `${emq.event} pixel quality below threshold` };
    return { ok: true };
  }
  return { ok: true }; // Unknown requirement — fail open (don't block)
}

/**
 * @param {object} args
 * @param {string[]} args.stages - stage list per creativeMix
 * @param {object|null} args.pixelHealth - latest pixel_health_snapshots row
 * @param {boolean} args.shopifyConnected
 * @param {number} [args.now=Date.now()]
 * @returns {Object<string, { state: "measured"|"unmeasured", reason?: string }>}
 */
export function dispatchUnmeasured({ stages = [], pixelHealth = null, shopifyConnected = false, now = Date.now() } = {}) {
  const result = {};
  const stale = snapshotIsStale(pixelHealth, now);
  for (const stage of stages) {
    const requires = STAGE_REQUIRES[stage] || [];
    if (requires.length === 0) {
      result[stage] = { state: "measured" };
      continue;
    }
    if (stale && requires.some((r) => r.startsWith("pixel"))) {
      result[stage] = { state: "unmeasured", reason: "Pixel health snapshot stale" };
      continue;
    }
    let failed = null;
    for (const req of requires) {
      const check = checkRequirement(req, { pixelHealth, shopifyConnected });
      if (!check.ok) { failed = check; break; }
    }
    result[stage] = failed ? { state: "unmeasured", reason: failed.reason } : { state: "measured" };
  }
  return result;
}
