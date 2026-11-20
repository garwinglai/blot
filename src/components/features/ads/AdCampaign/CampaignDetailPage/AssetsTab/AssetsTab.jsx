"use client";

import { PhotoIcon } from "@heroicons/react/24/outline";
import { useMetaAds } from "@/hooks";
import { TableLoading, TableError, TableEmpty, AdPreview } from "../shared";

export default function AssetsTab({ campaignId, datePreset }) {
  // `follow`: same shared read as the Ads tab (useCampaignMetaNumbers).
  const { ads, isLoading, error } = useMetaAds({ campaignId, datePreset, follow: true });

  if (isLoading) return <TableLoading message="Loading creatives..." />;
  if (error) return <TableError message={error} />;

  const uniqueCreatives = getUniqueCreatives(ads);
  if (uniqueCreatives.length === 0) return <TableEmpty message="No creatives found for this campaign" />;

  return (
    <div>
      <div className="grid [grid-template-columns:repeat(auto-fill,minmax(120px,1fr))] gap-4 w-full">
        {uniqueCreatives.map((creative) => (
          <AssetImage key={creative.id} creative={creative} />
        ))}
      </div>
    </div>
  );
}

// One grid tile. Hover reveals the expand icon; clicking opens the full ad.
// The placeholder is clickable too, since a creative with no image can still
// carry the headline and body worth reading.
function AssetImage({ creative }) {
  const url = creative?.imageUrl || creative?.thumbnailUrl;

  return (
    <AdPreview creative={creative} className="w-full rounded-lg">
      {url ? (
        <div className="aspect-square rounded-lg border border-slate/10 overflow-hidden bg-slate/5">
          <img src={url} alt="Creative" className="w-full h-full object-cover" />
        </div>
      ) : (
        <div className="aspect-square rounded-lg border border-slate/10 bg-slate/5 flex items-center justify-center">
          <PhotoIcon className="w-8 h-8 text-slate/30" />
        </div>
      )}
    </AdPreview>
  );
}

function getUniqueCreatives(ads) {
  const seen = new Set();
  const creatives = [];
  for (const ad of ads || []) {
    const c = ad.creative;
    if (!c?.id || seen.has(c.id)) continue;
    seen.add(c.id);
    creatives.push(c);
  }
  return creatives;
}
