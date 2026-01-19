"use client";

import { useState } from "react";
import { ChevronDownIcon, ChevronUpIcon } from "@heroicons/react/24/outline";
import { AssetCard } from "./AssetCard";

// Number of items to show in the first row (matches lg:grid-cols-4)
const ITEMS_PER_ROW = 4;

export function AssetGrid({ assets, onRename, onDelete, onOpen, onCategoryChange }) {
  const [isExpanded, setIsExpanded] = useState(false);

  const hasMoreItems = assets.length > ITEMS_PER_ROW;
  const displayedAssets = isExpanded ? assets : assets.slice(0, ITEMS_PER_ROW);
  const hiddenCount = assets.length - ITEMS_PER_ROW;

  return (
    <div>
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
        {displayedAssets.map((asset) => (
          <AssetCard
            key={asset.id}
            asset={asset}
            onRename={onRename}
            onDelete={onDelete}
            onOpen={onOpen}
            onCategoryChange={onCategoryChange}
          />
        ))}
      </div>

      {hasMoreItems && (
        <button
          onClick={() => setIsExpanded(!isExpanded)}
          className="w-full mt-4 py-2.5 flex items-center justify-center gap-2 text-sm text-slate hover:text-ink transition-colors rounded-lg hover:bg-silver/30"
        >
          {isExpanded ? (
            <>
              <ChevronUpIcon className="w-4 h-4" />
              <span>Show less</span>
            </>
          ) : (
            <>
              <ChevronDownIcon className="w-4 h-4" />
              <span>Show {hiddenCount} more asset{hiddenCount !== 1 ? 's' : ''}</span>
            </>
          )}
        </button>
      )}
    </div>
  );
}
