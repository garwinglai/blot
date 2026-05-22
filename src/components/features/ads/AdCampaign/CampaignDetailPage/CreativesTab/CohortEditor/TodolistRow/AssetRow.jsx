"use client";

import { useState } from "react";
import { useAssets } from "@/hooks/brand";
import RowShell from "./RowShell";
import { AssetPickerModal } from "../AssetPicker";

/**
 * Asset row — pick from library button + thumbnail when assigned.
 * Opens AssetPickerModal (Phase 5E) for browsing + uploading.
 */
export default function AssetRow({ creative, locked, filled, onUpdate, onLockToggle }) {
  const { assets } = useAssets();
  const [pickerOpen, setPickerOpen] = useState(false);
  const asset = creative?.asset_id ? (assets || []).find((a) => a.id === creative.asset_id) : null;

  return (
    <RowShell
      title="Asset"
      summary={asset?.file_name || (asset ? "Selected" : null)}
      filled={filled}
      locked={locked}
      onLockToggle={onLockToggle}
      inlineAction={
        <button
          type="button"
          onClick={() => setPickerOpen(true)}
          className="text-[11px] text-plum hover:underline"
        >
          Pick from library
        </button>
      }
    >
      {asset ? (
        <div className="flex items-center gap-3">
          <div className="w-16 h-16 rounded-md overflow-hidden bg-slate/10 border border-slate/15 shrink-0">
            {asset.url ? (
              <img src={asset.url} alt="" className="w-full h-full object-cover" />
            ) : null}
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-[12px] text-ink truncate">{asset.file_name || "Untitled asset"}</p>
            <button
              type="button"
              onClick={() => onUpdate(null)}
              className="text-[11px] text-slate hover:text-apricot mt-1"
            >
              Remove
            </button>
          </div>
        </div>
      ) : (
        <p className="text-[12px] text-slate/70">
          No asset assigned. Drop one in chat or click "Pick from library" above.
        </p>
      )}

      <AssetPickerModal
        isOpen={pickerOpen}
        onClose={() => setPickerOpen(false)}
        onPick={(a) => onUpdate(a.id)}
        selectedAssetId={creative?.asset_id || null}
      />
    </RowShell>
  );
}
