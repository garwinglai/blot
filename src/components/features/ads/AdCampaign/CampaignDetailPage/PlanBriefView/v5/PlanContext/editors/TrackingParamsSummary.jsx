"use client";

import { getPlanUrlParams } from "@/lib/ads/plan/trackingParams";

/**
 * A template value with its tokens written out in words. {campaign} resolves at
 * push to the Meta campaign name, so a single combined campaign shows the real
 * one; a split plan suffixes each campaign ("— Testing" / "— Scaling"), so it
 * stays generic rather than naming one of the two. {ad} always varies per ad.
 */
function displayValue(value, campaignName) {
  return String(value ?? "")
    .replaceAll("{campaign}", campaignName || "the campaign name")
    .replaceAll("{ad}", "the ad's angle");
}

/**
 * The tracking parameters, read-only, behind the Tracking row's chevron.
 *
 * Once a plan is pushed the editor is locked, and the row's "4 parameters" on
 * its own doesn't say WHICH four — so the one place that recorded what shipped
 * became unreadable at exactly the moment the user came back to check it.
 * Expanding is available before launch too: same row, one behaviour.
 */
export default function TrackingParamsSummary({ planData, campaignName, locked }) {
  const rows = getPlanUrlParams(planData).filter((r) => r.key);
  if (!rows.length) return null;

  return (
    <div>
      <dl className="space-y-0.5">
        {rows.map((r) => (
          <div key={r.key} className="flex gap-1.5">
            <dt className="shrink-0 font-mono text-[11px] leading-[1.55] text-ink/75">
              {r.key} <span className="text-slate/40">=</span>
            </dt>
            <dd className="min-w-0 break-words">{displayValue(r.value, campaignName)}</dd>
          </div>
        ))}
      </dl>
      {locked && (
        <p className="mt-1.5 text-slate/70">Set when the campaign launched. Locked now that it is live.</p>
      )}
    </div>
  );
}
