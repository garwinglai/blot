"use client";

/**
 * AovSourceBadge — single render for "where did this AOV come from?"
 *
 * Used in two places:
 *   1. BrandKit IndustryInfoTab — global business_economics AOV provenance
 *      (shopify_meta / shopify_all / manual)
 *   2. Plan brief SourceInputsSnapshotCard — per-plan AOV provenance
 *      (past_meta_campaign / product_price)
 *
 * The badge is intentionally compact and read-only. Detail (sample size,
 * window, campaign name) is shown inline rather than in a tooltip so a user
 * scanning a plan can see at a glance that the projection is grounded in
 * real data, not a guess.
 *
 * Pass `provenance` as the canonical shape:
 *   { source, campaign_id?, campaign_name?, sample?, window_days?, synced_at? }
 *
 * For legacy callers that pass primitive args, source/sampleSize/windowDays
 * are still accepted as direct props.
 */

const SOURCE_LABELS = {
  shopify_meta: "From Shopify (Meta-attributed)",
  shopify_all: "From Shopify",
  shopify: "From Shopify",
  past_meta_campaign: "From Past Meta",
  product_price: null, // No badge when AOV is just the product unit price
  manual: "Manual",
};

export default function AovSourceBadge({
  provenance,
  // Direct-prop fallback for legacy callers (BusinessInputs).
  source,
  sampleSize,
  windowDays,
}) {
  const resolved = provenance || { source, sample: sampleSize, window_days: windowDays };
  const label = SOURCE_LABELS[resolved?.source];
  if (!label) return null;

  const detail = buildDetail(resolved);
  return (
    <span className="ml-2 inline-flex items-center rounded-md bg-plum/10 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-plum">
      {label}{detail}
    </span>
  );
}

function buildDetail(p) {
  if (!p) return "";
  // Manual: no sample to show — the user typed the value themselves.
  if (p.source === "manual") return "";
  // Past Meta: campaign name takes precedence over a generic sample line.
  if (p.source === "past_meta_campaign") {
    const parts = [];
    if (p.campaign_name) parts.push(p.campaign_name);
    if (p.sample && p.window_days) {
      parts.push(`${p.sample} purchase${p.sample === 1 ? "" : "s"} / ${p.window_days}d`);
    }
    return parts.length > 0 ? ` · ${parts.join(" · ")}` : "";
  }
  // Shopify family: just sample + window.
  if (p.sample && p.window_days) {
    return ` · ${p.sample} order${p.sample === 1 ? "" : "s"} / ${p.window_days}d`;
  }
  return "";
}
