"use client";

import { useMemo, useState } from "react";
import { PhotoIcon, ArrowsPointingOutIcon } from "@heroicons/react/24/outline";
import { useAssets } from "@/hooks/brand";
import { Modal } from "@/components/ui/Modal";
import { CREATIVE_ASPECTS, aspectToCss } from "@/lib/ads/creative/aspectRatio";
import { useFieldSaver } from "../useFieldSaver";
import FieldShell from "./FieldShell";
import AssetPickerModal from "./AssetPickerModal";

/**
 * Attaches an asset (image/video) to a creative. row_key="asset" stores the
 * PRIMARY (1:1) asset UUID on the cohort draft row; the box also carries an
 * `asset_variants` map ({ "1:1", "4:5", "9:16" }) generated together on "Use
 * this creative".
 *
 * Layout: the "Asset" label and the add/change button sit on one header row
 * (label left, button right). Below, each generated aspect shows as a small
 * thumbnail in a row; clicking one enlarges it. Legacy boxes (no variants) show
 * the single asset thumbnail.
 */
export default function AssetField({ planId, adIndex, creative, onSaved, onPreviewChange }) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [enlarged, setEnlarged] = useState(null); // { url, label } | null
  const { rawAssets } = useAssets();

  const { value, onChange, saving, error } = useFieldSaver({
    planId, adIndex, rowKey: "asset",
    currentValue: creative.asset_id || null,
    onSaved,
    onLocalChange: (v) => onPreviewChange?.("asset_id", v || null),
  });

  const assetById = useMemo(() => {
    const m = {};
    for (const a of rawAssets || []) m[a.id] = a;
    return m;
  }, [rawAssets]);

  const handleSelect = (assetId) => {
    onChange(assetId);
    setPickerOpen(false);
  };

  // Variants are valid only while the 1:1 still matches the box's asset_id. A
  // manual asset swap (via the picker) leaves the old variant set stale, so we
  // fall back to showing just the chosen asset until it's regenerated.
  const variants = creative.asset_variants;
  const variantsValid =
    variants && variants["1:1"]?.asset_id && variants["1:1"].asset_id === value;

  // The row of thumbnails to render.
  const thumbs = [];
  if (variantsValid) {
    for (const ar of CREATIVE_ASPECTS) {
      const assetId = variants[ar]?.asset_id;
      const a = assetId ? assetById[assetId] : null;
      if (a?.url) thumbs.push({ label: ar, url: a.url, asset: a });
    }
  } else if (value) {
    const a = assetById[value];
    if (a?.url) thumbs.push({ label: null, url: a.url, asset: a });
  }

  return (
    <>
      <FieldShell
        label="Asset"
        as="div"
        required
        saving={saving}
        error={error}
        hint={<ChangeButton onClick={() => setPickerOpen(true)} hasAsset={Boolean(value)} />}
      >
        {thumbs.length > 0 ? (
          <div className="flex items-end gap-2.5">
            {thumbs.map((t) => (
              <VariantThumb key={t.label || "asset"} thumb={t} onEnlarge={() => setEnlarged(t)} />
            ))}
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setPickerOpen(true)}
            className="w-full aspect-[4/3] max-w-[180px] rounded-md border border-dashed border-slate/30 bg-paper hover:border-plum/40 flex flex-col items-center justify-center gap-1 text-slate/55 hover:text-plum transition-colors"
          >
            <PhotoIcon className="w-6 h-6" />
            <span className="text-[11px] font-medium">+ Asset</span>
          </button>
        )}
      </FieldShell>

      {pickerOpen && (
        <AssetPickerModal
          isOpen={pickerOpen}
          onClose={() => setPickerOpen(false)}
          onSelect={handleSelect}
          selectedId={value}
        />
      )}

      <Modal
        isOpen={Boolean(enlarged)}
        onClose={() => setEnlarged(null)}
        maxWidth="max-w-2xl"
        showCloseButton
        title={enlarged?.label ? `${enlarged.label}` : "Preview"}
      >
        {enlarged && (
          <div className="flex items-center justify-center p-2">
            <img
              src={enlarged.url}
              alt=""
              className="max-h-[72vh] w-auto rounded-md object-contain"
            />
          </div>
        )}
      </Modal>
    </>
  );
}

/**
 * One aspect thumbnail, sized to its ratio (fixed height, ratio-derived width).
 * Click to enlarge. Label sits underneath.
 */
function VariantThumb({ thumb, onEnlarge }) {
  const isImage = thumb.asset?.url && !(thumb.asset?.mime_type || "").startsWith("video/");
  return (
    <div className="flex flex-col items-center gap-1">
      <button
        type="button"
        onClick={onEnlarge}
        aria-label={`Enlarge ${thumb.label || "asset"}`}
        className="group relative rounded-md border border-slate/25 overflow-hidden bg-paper hover:border-slate/40 focus:outline-none focus:ring-2 focus:ring-plum/30 transition-colors"
        style={{ height: 84, aspectRatio: aspectToCss(thumb.label || "1:1") }}
      >
        {isImage ? (
          <img src={thumb.url} alt="" className="w-full h-full object-cover" />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-slate/60">
            <PhotoIcon className="w-5 h-5" />
          </div>
        )}
        <div className="absolute inset-0 bg-coal/0 group-hover:bg-coal/25 transition-colors flex items-center justify-center">
          <ArrowsPointingOutIcon className="w-4 h-4 text-white opacity-0 group-hover:opacity-100 transition-opacity" />
        </div>
      </button>
      {thumb.label && (
        <span className="text-[10px] text-slate/60 font-medium leading-none">{thumb.label}</span>
      )}
    </div>
  );
}

/** Compact add/change control that lives in the section header, right-aligned. */
function ChangeButton({ onClick, hasAsset }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="text-[11px] font-medium text-plum hover:text-plum/80 transition-colors"
    >
      {hasAsset ? "Change" : "+ Add image"}
    </button>
  );
}
