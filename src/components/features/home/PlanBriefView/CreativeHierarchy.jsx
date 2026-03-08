"use client";

import { SparklesIcon } from "@heroicons/react/24/outline";
import { BUDGET_TIERS } from "@/lib/ads/business/tiers";

const MAX_VISIBLE_SLOTS = 4;

export default function CreativeHierarchy({ data }) {
  const campaignName = data.campaign_name || "Campaign";
  const adSet = data.ad_sets?.[0];
  const budgetDisplay = data.budget_display || "";
  const tier = BUDGET_TIERS[data.budget_tier] || BUDGET_TIERS.tier_0;
  const creativeRange = `${tier.creatives.min}-${tier.creatives.max}`;
  const allImages = getAllImages(data);
  const visibleSlots = allImages.slice(0, MAX_VISIBLE_SLOTS);
  const remaining = Math.max(0, tier.creatives.max - visibleSlots.length);

  return (
    <div className="bg-slate/3 rounded-xl p-5 border border-slate/8">
      {/* Campaign node */}
      <div className="flex justify-center">
        <div className="bg-plum/10 border border-plum/20 rounded-lg px-4 py-2 text-center">
          <p className="text-[11px] text-plum font-medium uppercase tracking-wide">Campaign</p>
          <p className="text-sm font-medium text-ink truncate max-w-[200px]">{campaignName}</p>
        </div>
      </div>
      <div className="flex justify-center"><div className="w-px h-5 bg-slate/20" /></div>

      {/* Ad Set node */}
      <div className="flex justify-center">
        <div className="bg-sky/10 border border-sky/20 rounded-lg px-4 py-2 text-center">
          <p className="text-[11px] text-sky font-medium uppercase tracking-wide">Ad Set</p>
          <p className="text-sm text-ink">{adSet?.name || "Advantage+ Broad"}</p>
          <p className="text-xs text-slate">{budgetDisplay}</p>
        </div>
      </div>
      <div className="flex justify-center"><div className="w-px h-4 bg-slate/20" /></div>

      {/* Branching line */}
      <div className="flex justify-center">
        <div className="h-px bg-slate/15" style={{ width: `${Math.min(visibleSlots.length + (remaining > 0 ? 1 : 0), 5) * 68}px` }} />
      </div>

      {/* Ad slots */}
      <div className="flex justify-center gap-3 mt-1">
        {visibleSlots.map((img, i) => (
          <div key={img.url || i} className="flex flex-col items-center gap-1">
            <div className="w-12 h-12 rounded-lg overflow-hidden border border-slate/15 bg-slate/5">
              {img.url ? (
                <img src={img.url} alt={`Ad ${i + 1}`} className="w-full h-full object-cover" />
              ) : (
                <div className="w-full h-full flex items-center justify-center"><SparklesIcon className="w-5 h-5 text-slate/40" /></div>
              )}
            </div>
            <p className="text-[10px] text-slate">Ad {i + 1}</p>
          </div>
        ))}
        {remaining > 0 && (
          <div className="flex flex-col items-center gap-1">
            <div className="w-12 h-12 rounded-lg border border-dashed border-slate/20 flex items-center justify-center bg-slate/3">
              <span className="text-xs text-slate">+{remaining}</span>
            </div>
            <p className="text-[10px] text-slate">more</p>
          </div>
        )}
      </div>

      {/* Creative count label */}
      <p className="text-center text-[12px] text-slate mt-3">{creativeRange} creatives will be tested</p>

      {/* Educational callout */}
      <div className="mt-4 bg-grape/5 rounded-lg px-3 py-2.5">
        <p className="text-[12px] text-ink/70 leading-relaxed">
          Meta&apos;s AI tests all your creatives and automatically shows the best-performing ones to the right people.
        </p>
      </div>
    </div>
  );
}

function getAllImages(data) {
  const groups = data.product_groups || [];
  if (groups.length > 0) return groups.flatMap((g) => g.images || []);
  return (data.image_urls || data.images || []).map((url) => (typeof url === "string" ? { url } : url));
}
