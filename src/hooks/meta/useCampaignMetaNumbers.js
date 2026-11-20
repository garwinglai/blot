import { useCallback, useEffect, useMemo } from "react";
import { useMetaCampaign } from "./useMetaCampaigns";
import { useMetaAdSets } from "./useMetaAdSets";
import { useMetaAds } from "./useMetaAds";

/**
 * One owner for a campaign page's Meta numbers: campaign, ad sets and ads, asked
 * for together so the three levels always come from the same moment.
 *
 * ⚠️ WHY ONE OWNER. Each tab used to ask Meta on its own mount, so an ad set card
 * loaded at 10:40 sat next to ad cards loaded at 10:46. On a fresh launch that
 * read as 3 impressions for the ad set and 6 across its ads (2026-11-19). Now
 * this hook, mounted for the whole page, does every ask, and the tabs read the
 * same SWR keys with `follow: true`.
 *
 * `pollMs(ads)` decides a poll from the latest ads (the review chip polls while an
 * ad is in review). The poll refreshes all three levels, never the ads alone.
 *
 * `fetchedAt` is the OLDEST of the three, so "Updated" never claims more
 * freshness than the stalest number on screen.
 */
export function useCampaignMetaNumbers(campaignId, { datePreset, pollMs } = {}) {
  const c = useMetaCampaign(campaignId, { datePreset });
  const s = useMetaAdSets({ campaignId, datePreset });
  const a = useMetaAds({ campaignId, datePreset });

  const { mutate: mutateC } = c;
  const { mutate: mutateS } = s;
  const { mutate: mutateA } = a;
  const refresh = useCallback(
    () => Promise.all([mutateC(), mutateS(), mutateA()]),
    [mutateC, mutateS, mutateA]
  );

  const interval = pollMs ? pollMs(a.ads) : 0;
  useEffect(() => {
    if (!interval) return undefined;
    const id = setInterval(refresh, interval);
    return () => clearInterval(id);
  }, [interval, refresh]);

  const fetchedAt = useMemo(() => {
    const stamps = [c.fetchedAt, s.fetchedAt, a.fetchedAt].filter(Boolean);
    if (stamps.length < 3) return null;
    return stamps.sort()[0];
  }, [c.fetchedAt, s.fetchedAt, a.fetchedAt]);

  return { campaign: c, adsets: s, ads: a, refresh, fetchedAt };
}
