"use client";

import { BookmarkIcon } from "@heroicons/react/24/outline";
import EmptyState from "@/components/ui/EmptyState/EmptyState";
import CompetitorAdCard from "./CompetitorAdCard";
import PlatformIcon from "./PlatformIcon";

// The library holds saved competitor ads. Filtering happens upstream.
export default function SavedLibrary({ rows, onUnsave, onOpenAd }) {
  if (!rows.length) {
    return (
      <EmptyState
        icon={<BookmarkIcon className="w-10 h-10" />}
        title="No saved ads yet"
        description="Save ads from Search to keep them here for later."
      />
    );
  }

  return (
    <div className="grid grid-cols-1 @min-[360px]:grid-cols-2 @min-[520px]:grid-cols-3 @min-[860px]:grid-cols-4 gap-3">
      {rows.map((row) => (
        <div key={row.id} className="flex flex-col">
          <div className="flex items-center gap-1.5 mb-1.5 px-0.5 text-xs font-medium text-slate">
            <PlatformIcon platform="facebook" className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Facebook ad</span>
          </div>
          <CompetitorAdCard
            ad={row.ad_data}
            saved
            onUnsave={() => onUnsave(row.id)}
            onOpen={() => onOpenAd(row.ad_data)}
          />
        </div>
      ))}
    </div>
  );
}
