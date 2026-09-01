"use client";

import { runningDays } from "@/lib/ads/research/groupByAdvertiser";
import { BUILDING_DAYS, PROVEN_DAYS } from "@/lib/ads/research/competitorStats";
import ChartCard from "./ChartCard";

const SHOWN = 6;

const toneOf = (days) => {
  if (days >= PROVEN_DAYS) return "bg-sage-deep";
  if (days >= BUILDING_DAYS) return "bg-amber-deep";
  return "bg-apricot-deep";
};

/**
 * The individual ads that have outlasted everything else on this page.
 *
 * ⚠️ THE UNIT IS AN AD, NOT AN ADVERTISER, AND THAT IS THE POINT. Every other
 * number here describes a brand. This one names the specific creative somebody
 * has chosen not to switch off for months, which is the only thing on the page
 * a reader can go and copy. An agency briefing ends here, not at the ad counts.
 *
 * ⚠️ THE LINE AT ${PROVEN_DAYS} DAYS IS THE WHOLE CHART. Bar lengths alone
 * invite ranking the top few against each other, which is a comparison the data
 * cannot support — Meta publishes no spend, so a 400 day ad is not "better" than
 * a 200 day one, both are simply proven. What the reader needs is which side of
 * the line each ad falls on.
 *
 * ⚠️ DRAWN FROM THE ADS BELOW, NOT FROM THE FULL LIBRARY. `stats.longest_days`
 * is computed over everything fetched, so it can exceed anything here. This
 * chart has to stay checkable against the cards on the same screen, so it counts
 * only what is actually displayed and says so.
 */
export default function RunnersChart({ brands, read }) {
  const ads = brands
    .flatMap((b) => (b.ads || []).map((a) => ({ ad: a, brand: b.page_name, days: runningDays(a) })))
    .filter((r) => r.days != null && r.days > 0)
    .sort((a, b) => b.days - a.days)
    .slice(0, SHOWN);

  if (ads.length < 2) return null;

  const max = Math.max(...ads.map((r) => r.days), PROVEN_DAYS);

  return (
    <ChartCard
      title="The ads that have survived longest"
      hint={`Days each ad has been running. Past ${PROVEN_DAYS} days, somebody has chosen to keep paying for it through a full fatigue cycle.`}
      read={read}
    >
      <div className="relative space-y-2">
        {/* The proven line, drawn behind the bars and inset by the label
            column so it lands on the plot rather than on the text. */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 border-l border-dashed border-silver/50"
          style={{ left: `${(PROVEN_DAYS / max) * 100}%` }}
        />
        {ads.map(({ ad, brand, days }) => (
          <div key={ad.id || `${brand}-${days}`} className="relative">
            <div className="mb-1 flex items-baseline justify-between gap-3">
              <span className="min-w-0 truncate text-[12px] text-slate">
                <span className="text-ink">{brand}</span>
                {ad.ad_creative_bodies?.[0] && (
                  <span> · &ldquo;{ad.ad_creative_bodies[0].slice(0, 52).trim()}&hellip;&rdquo;</span>
                )}
              </span>
              <span className="shrink-0 text-[11.5px] tabular-nums text-slate">{days}d</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-silver/15">
              <span
                className={`block h-full rounded-full ${toneOf(days)}`}
                style={{ width: `${Math.max((days / max) * 100, 1.5)}%` }}
              />
            </div>
          </div>
        ))}
      </div>
      <p className="mt-3 text-[11.5px] text-slate">
        <span className="inline-block h-2 w-2 rounded-[2px] bg-sage-deep align-middle" />
        <span className="ml-1.5 align-middle">
          Proven, past {PROVEN_DAYS} days. Everything left of the line is still being tested.
        </span>
      </p>
    </ChartCard>
  );
}
