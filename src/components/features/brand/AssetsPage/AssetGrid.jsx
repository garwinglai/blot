"use client";

import { useState } from "react";
import { ChevronDownIcon, ChevronUpIcon } from "@heroicons/react/24/outline";
import { AssetCard } from "./AssetCard";

const INITIAL_COUNT = 8;

export function AssetGrid({ assets, onRename, onDelete, onOpen, onCategoryChange }) {
  const [isExpanded, setIsExpanded] = useState(false);

  const hasMoreItems = assets.length > INITIAL_COUNT;
  const displayedAssets = isExpanded ? assets : assets.slice(0, INITIAL_COUNT);
  const hiddenCount = assets.length - INITIAL_COUNT;

  return (
    <div>
      <div className="grid grid-cols-2 gap-3">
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
          className="w-full mt-3 py-2 flex items-center justify-center gap-2 text-xs text-slate hover:text-ink transition-colors rounded-lg hover:bg-silver/30"
        >
          {isExpanded ? (
            <>
              <ChevronUpIcon className="w-3.5 h-3.5" />
              <span>Show less</span>
            </>
          ) : (
            <>
              <ChevronDownIcon className="w-3.5 h-3.5" />
              <span>Show {hiddenCount} more asset{hiddenCount !== 1 ? "s" : ""}</span>
            </>
          )}
        </button>
      )}
    </div>
  );
}
