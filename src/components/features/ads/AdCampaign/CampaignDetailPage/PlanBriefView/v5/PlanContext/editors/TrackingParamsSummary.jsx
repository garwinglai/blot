"use client";

import { getPlanUrlParams } from "@/lib/ads/plan/trackingParams";

/**
 * A template value with its tokens written out in words.
 *
 * {campaign} resolves at push to the Meta campaign name, so a single combined
 * campaign shows the real one; a split plan suffixes each campaign ("— Testing"
 * / "— Scaling"), so it stays generic rather than naming one of the two.
 *
 * ⚠️ THE REST ARE META'S MACROS AND ARE SUBSTITUTED BY META, NOT BY US. They are
 * stored and shown as the literal {{...}} string, which is correct — the value
 * only exists once an ad renders. Saying so in words is the whole job of this
 * component: a row reading "{{ad.id}}" looks like a bug to anyone who has not
 * read Meta's docs.
 */
function displayValue(value, campaignName) {
  return String(value ?? "")
    .replaceAll("{campaign}", campaignName || "the campaign name")
    .replaceAll("{ad}", "this ad's Meta id")
    .replaceAll("{{ad.id}}", "this ad's Meta id")
    .replaceAll("{{placement}}", "where the ad was seen")
    .replaceAll("{{site_source_name}}", "which app it was seen in");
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
        <p className="mt-1.5 text-slate">Set when the campaign launched. Locked now that it is live.</p>
      )}
    </div>
  );
}
