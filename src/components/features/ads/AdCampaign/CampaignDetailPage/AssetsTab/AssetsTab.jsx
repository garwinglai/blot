"use client";

import { PhotoIcon } from "@heroicons/react/24/outline";
import { useMetaAds } from "@/hooks";
import { TableLoading, TableError, TableEmpty } from "../shared";

export default function AssetsTab({ campaignId, datePreset }) {
  const { ads, isLoading, error } = useMetaAds({ campaignId, datePreset });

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

function AssetImage({ creative }) {
  const url = creative?.imageUrl || creative?.thumbnailUrl;

  if (url) {
    return (
      <div className="aspect-square rounded-lg border border-slate/10 overflow-hidden bg-slate/5">
        <img src={url} alt="Creative" className="w-full h-full object-cover" />
      </div>
    );
  }

  return (
    <div className="aspect-square rounded-lg border border-slate/10 bg-slate/5 flex items-center justify-center">
      <PhotoIcon className="w-8 h-8 text-slate/30" />
    </div>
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
