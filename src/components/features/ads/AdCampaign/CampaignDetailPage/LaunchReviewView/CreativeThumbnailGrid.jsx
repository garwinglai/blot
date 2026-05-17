"use client";

import { getCampaignsFromPlan } from "@/lib/ads/draft/getCampaignsFromPlan";
import { groupAdsByAdSet } from "./utils";

export default function CreativeThumbnailGrid({ planData, generatedAds }) {
  const groups = groupAdsByAdSet(generatedAds);
  const campaigns = getCampaignsFromPlan(planData);
  const sections = [];
  for (const c of campaigns) {
    for (const set of c.ad_sets || []) {
      const local = set.ad_set_id_local || `local_${set.role || "default"}`;
      const ads = groups[local] || [];
      if (ads.length === 0) continue;
      sections.push({
        key: local,
        name: set.name || set.role || "Ad set",
        ads,
      });
    }
  }
  if (sections.length === 0) return null;

  return (
    <div className="space-y-4">
      {sections.map((sec) => (
        <div key={sec.key}>
          <p className="text-[12px] text-slate mb-2">
            {sec.name} <span className="text-slate/55">· {sec.ads.length} ad{sec.ads.length === 1 ? "" : "s"}</span>
          </p>
          <div className="grid grid-cols-4 gap-2">
            {sec.ads.map((ad) => (
              <div
                key={ad.id}
                className="aspect-square rounded-md overflow-hidden border border-slate/15 bg-slate/5"
              >
                {ad.image_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={ad.image_url} alt="" className="w-full h-full object-cover" />
                ) : null}
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
