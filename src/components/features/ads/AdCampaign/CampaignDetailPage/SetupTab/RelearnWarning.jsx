"use client";

import useSWR from "swr";
import { buildAdSetsUrl } from "@/hooks/meta/useMetaAdSets";
import { buildAdsUrl } from "@/hooks/meta/useMetaAds";
import { relearnWarning, engagementFrom } from "@/lib/ads/meta/relearnWarning";

const fetcher = (url) => fetch(url).then((r) => r.json());

/**
 * What a live change costs, listed, before the owner continues (lib/ads/meta/relearnWarning).
 *
 * ⚠️ IT SAYS ONLY WHAT APPLIES. It reads, while open, what this ad and its ad set have actually
 * done on Meta: ever delivered (lifetime impressions), likes + comments + shares, and the last
 * 7 days' results for the pace. An ad that never ran is told nothing is lost. The Setup tab
 * skips insights to stay fast, so these are fetched here and only here.
 *
 * @param {{ scope?: "ad"|"adset"|"campaign", campaignId?: string, adSetId?: string, adId?: string,
 *   adSetName?: string, adCount?: number }} props
 */
export default function RelearnWarning({ scope = "adset", campaignId = null, adSetId = null, adId = null, adSetName = null, adCount = null }) {
  const lifetimeSets = useSWR(campaignId ? buildAdSetsUrl({ campaignId, datePreset: "maximum" }) : null, fetcher);
  const weekSets = useSWR(campaignId && adSetId ? buildAdSetsUrl({ campaignId, datePreset: "last_7d" }) : null, fetcher);
  const lifetimeAds = useSWR(campaignId && adId ? buildAdsUrl({ campaignId, datePreset: "maximum" }) : null, fetcher);

  const sets = lifetimeSets.data?.adsets;
  const set = sets?.find((s) => s.id === adSetId);
  const ad = lifetimeAds.data?.ads?.find((a) => a.id === adId);
  const delivered = deliveredFor(scope, { sets, set, ad });
  const engagement = ad?.insights ? engagementFrom(ad.insights.actions) : null;
  const week = weekSets.data?.adsets?.find((s) => s.id === adSetId)?.insights;
  const resultsPerWeek = week ? week.conversions ?? null : null;
  const checking = campaignId && delivered == null && (lifetimeSets.isLoading || lifetimeAds.isLoading);

  if (checking) {
    return <p className="text-[13px] leading-relaxed text-slate">Checking what this has done on Meta…</p>;
  }
  const { lead, before, learning, during } = relearnWarning({ scope, adSetName, adCount, resultsPerWeek, delivered, engagement });

  return (
    <div className="space-y-3 text-[13px] leading-relaxed text-ink">
      {lead && <p>{lead}</p>}
      {before.length > 0 && (
        <ul className="list-disc space-y-1 pl-5">
          {before.map((line) => <li key={line}>{line}</li>)}
        </ul>
      )}
      {learning && (
        <div>
          <p className="font-medium">{learning}</p>
          <p className="mt-1 text-slate">While it relearns:</p>
          <ul className="mt-1 list-disc space-y-1 pl-5 text-slate">
            {during.map((line) => <li key={line}>{line}</li>)}
          </ul>
        </div>
      )}
    </div>
  );
}

/**
 * Has the thing being changed ever been shown to anyone? Null when the reads did not answer,
 * which keeps the full warning. Pure.
 *
 * ⚠️ NO INSIGHTS IS AMBIGUOUS. Meta returns none for an ad that never ran AND the read returns
 * none when the insights call failed, so an ad with no insights counts as never-run only when
 * its ad set also shows no delivery. Telling an owner "nothing is lost" off a failed read is
 * the one wrong answer here.
 */
export function deliveredFor(scope, { sets, set, ad }) {
  const shown = (row) => (row?.insights ? (row.insights.impressions || 0) > 0 : null);
  if (scope === "ad") {
    if (!ad) return null;
    const own = shown(ad);
    if (own != null) return own;
    if (!set) return null;
    return shown(set) ?? false;
  }
  if (scope === "adset") return set ? (shown(set) ?? false) : null;
  if (!Array.isArray(sets) || !sets.length) return null;
  return sets.some((s) => (s.insights?.impressions || 0) > 0);
}
