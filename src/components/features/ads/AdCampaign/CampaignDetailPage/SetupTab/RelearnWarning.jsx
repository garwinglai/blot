"use client";

import useSWR from "swr";
import { buildAdSetsUrl } from "@/hooks/meta/useMetaAdSets";
import { relearnWarning } from "@/lib/ads/meta/relearnWarning";

const fetcher = (url) => fetch(url).then((r) => r.json());

/**
 * What a live change costs, listed, before the owner continues (lib/ads/meta/relearnWarning).
 *
 * The ad set's last 7 days are read only while this is open: the Setup tab skips insights to
 * stay fast, and the pace is the one number that turns "about 50 results" into "about 12
 * weeks for you". Until it arrives, the line reads without it.
 *
 * @param {{ scope?: "ad"|"adset"|"campaign", campaignId?: string, adSetId?: string,
 *   adSetName?: string, adCount?: number }} props
 */
export default function RelearnWarning({ scope = "adset", campaignId = null, adSetId = null, adSetName = null, adCount = null }) {
  const { data } = useSWR(
    campaignId && adSetId ? buildAdSetsUrl({ campaignId, datePreset: "last_7d" }) : null,
    fetcher,
  );
  const week = (data?.adsets || []).find((s) => s.id === adSetId)?.insights;
  const resultsPerWeek = week ? week.conversions ?? null : null;
  const { before, learning, during } = relearnWarning({ scope, adSetName, adCount, resultsPerWeek });

  return (
    <div className="space-y-3 text-[13px] leading-relaxed text-ink">
      {before.length > 0 && (
        <ul className="list-disc space-y-1 pl-5">
          {before.map((line) => <li key={line}>{line}</li>)}
        </ul>
      )}
      <div>
        <p className="font-medium">{learning}</p>
        <p className="mt-1 text-slate">While it relearns:</p>
        <ul className="mt-1 list-disc space-y-1 pl-5 text-slate">
          {during.map((line) => <li key={line}>{line}</li>)}
        </ul>
      </div>
    </div>
  );
}
