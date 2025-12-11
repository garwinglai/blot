"use client";

import { AssetCard } from "./AssetCard";

export function AssetGrid({ assets, onRename, onDelete, onOpen }) {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
      {assets.map((asset) => (
        <AssetCard
          key={asset.id}
          asset={asset}
          onRename={onRename}
          onDelete={onDelete}
          onOpen={onOpen}
        />
      ))}
    </div>
  );
}
