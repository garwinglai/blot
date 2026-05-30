"use client";

import { useState } from "react";
import { PhotoIcon } from "@heroicons/react/24/outline";
import { useAssets } from "@/hooks/brand";
import { useFieldSaver } from "../useFieldSaver";
import FieldShell from "./FieldShell";
import AssetPickerModal from "./AssetPickerModal";

/**
 * Attaches an asset (image/video) to a creative. row_key="asset" stores
 * the asset UUID on the cohort draft row.
 *
 * Click the thumbnail (or placeholder) to open the picker. The form field
 * uses the same useFieldSaver pattern as the copy fields so the PATCH and
 * preview-overlay plumbing matches the rest of the form.
 */
export default function AssetField({ planId, adIndex, creative, onSaved, onPreviewChange }) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const { rawAssets } = useAssets();

  const { value, onChange, saving, error } = useFieldSaver({
    planId, adIndex, rowKey: "asset",
    currentValue: creative.asset_id || null,
    onSaved,
    onLocalChange: (v) => onPreviewChange?.("asset_id", v || null),
  });

  const asset = value
    ? (rawAssets || []).find((a) => a.id === value) || null
    : null;
  const isImage = asset?.url && !(asset?.mime_type || "").startsWith("video/");

  const handleSelect = (assetId) => {
    onChange(assetId);
    setPickerOpen(false);
  };

  return (
    <>
      <FieldShell label="Asset" as="div" required saving={saving} error={error}>
        <button
          type="button"
          onClick={() => setPickerOpen(true)}
          className="group relative w-full aspect-[4/3] max-w-[180px] rounded-md border border-slate/25 bg-paper hover:border-slate/40 focus:outline-none focus:ring-2 focus:ring-plum/30 overflow-hidden transition-colors"
        >
          {asset && isImage ? (
            <>
              <img src={asset.url} alt="" className="w-full h-full object-cover" />
              <div className="absolute inset-0 bg-coal/0 group-hover:bg-coal/30 transition-colors flex items-center justify-center">
                <span className="text-white text-[11px] font-medium opacity-0 group-hover:opacity-100 transition-opacity">
                  Change
                </span>
              </div>
            </>
          ) : asset ? (
            <div className="w-full h-full flex flex-col items-center justify-center gap-1 text-slate/70 text-[11px]">
              <PhotoIcon className="w-6 h-6" />
              <span className="truncate max-w-[140px]">{asset.file_name || "Video asset"}</span>
              <span className="text-slate/45">Click to change</span>
            </div>
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center gap-1 text-slate/55 hover:text-plum transition-colors">
              <PhotoIcon className="w-6 h-6" />
              <span className="text-[11px] font-medium">+ Asset</span>
            </div>
          )}
        </button>
      </FieldShell>

      {pickerOpen && (
        <AssetPickerModal
          isOpen={pickerOpen}
          onClose={() => setPickerOpen(false)}
          onSelect={handleSelect}
          selectedId={value}
        />
      )}
    </>
  );
}
