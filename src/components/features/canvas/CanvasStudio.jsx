"use client";

import { useState } from "react";
import { PhotoIcon } from "@heroicons/react/24/outline";
import { useAssets } from "@/hooks";
import AssetPickerModal from "@/components/features/ads/AdCampaign/CampaignDetailPage/CreativesTab/CreativeEditableFields/fields/AssetPickerModal";
import useCanvasStudio from "./useCanvasStudio";
import HistoryStrip from "./HistoryStrip";
import CanvasToolbar from "./CanvasToolbar";
import CanvasActions from "./CanvasActions";
import AIEditPanel from "./AIEditPanel";
import EditStage from "./EditStage";

const CHECKER = "repeating-conic-gradient(#e2e2e2 0% 25%, #f2f2f2 0% 50%) 50% / 18px 18px";

function AddImageButton({ onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="shrink-0 inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[13px] font-medium rounded-md bg-plum text-cream hover:bg-plum/90 transition-colors"
    >
      <PhotoIcon className="w-4 h-4" />
      Add image
    </button>
  );
}

/**
 * Canvas studio — the canvas shows immediately. "Add image" appends an asset to
 * the history; click any thumbnail to make it the active image AI works on, or
 * X to remove it. Select a spot (Smart Select or Brush) and AI edits just that
 * region. In-memory session, no schema changes.
 */
export default function CanvasStudio({ seedImageUrl }) {
  const s = useCanvasStudio(seedImageUrl);
  const { rawAssets } = useAssets();
  const [pickerOpen, setPickerOpen] = useState(false);
  const [selectedAssetId, setSelectedAssetId] = useState(null);

  const handleSelectAsset = (id) => {
    const asset = (rawAssets || []).find((a) => a.id === id);
    if (asset?.url) {
      setSelectedAssetId(id);
      s.addImage(asset.url, asset.file_name || "Image");
    }
    setPickerOpen(false);
  };

  return (
    <div className="h-full flex flex-col gap-2.5 p-3 overflow-hidden">
      {/* Header — title + what the canvas is for. pr-9 keeps the copy clear of
          the panel's top-right close (X) button. */}
      <div className="shrink-0 pr-9">
        <h2 className="text-base font-semibold text-ink">Canvas</h2>
        <p className="text-[12px] text-slate/70 leading-snug mt-0.5">
          Fine-tune a single image — add or rework text, remove backgrounds, and edit specific spots. For larger generations, use chat.
        </p>
      </div>

      {/* Body — canvas on the left, AI edit on the right. */}
      <div className="flex-1 min-h-0 flex gap-3">
        <div className="flex-1 min-w-0 flex flex-col gap-2.5">
          <div className="flex items-center justify-between gap-2 shrink-0">
            <CanvasToolbar
              tool={s.tool}
              onSetTool={s.switchTool}
              hasSelection={s.hasSelection}
              onClear={s.clearSelection}
              busy={!!s.busy}
              disabled={!s.image}
            />
            {s.image && <CanvasActions imageUrl={s.image.url} />}
          </div>

          <div className="flex-1 min-h-0 relative">
            {s.image ? (
              <EditStage
                image={s.image}
                tool={s.tool}
                brushLines={s.brushLines}
                setBrushLines={s.setBrushLines}
                selection={s.selection}
                onSegment={s.segmentAt}
                busy={!!s.busy}
              />
            ) : (
              <div
                className="w-full h-full rounded-xl flex flex-col items-center justify-center gap-3 text-slate/70"
                style={{ background: CHECKER }}
              >
                <div className="w-12 h-12 rounded-xl bg-paper/80 flex items-center justify-center shadow-sm">
                  <PhotoIcon className="w-6 h-6 text-slate" />
                </div>
                <span className="text-sm font-medium">Add an image to start editing</span>
              </div>
            )}
            {s.busy === "selecting" && (
              <div className="absolute inset-0 flex items-center justify-center bg-paper/40 pointer-events-none">
                <span className="text-sm text-ink bg-paper/90 px-3 py-1.5 rounded-full shadow-sm">Selecting…</span>
              </div>
            )}
          </div>
        </div>

        {/* Right side panel — AI edit. */}
        <div className="shrink-0 w-[244px] overflow-y-auto border-l border-slate/15 pl-3">
          <AIEditPanel hasImage={!!s.image} hasSelection={s.hasSelection} busy={s.busy} error={s.error} onApply={s.applyEdit} />
        </div>
      </div>

      {/* Footer — image history (scrollable) on the left, Add image on the right. */}
      <div className="shrink-0 border-t border-slate/15 pt-2 flex items-center justify-between gap-3">
        <HistoryStrip
          history={s.history}
          currentId={s.image?.id}
          onSelect={s.selectThumb}
          onRemove={s.removeFromHistory}
        />
        <AddImageButton onClick={() => setPickerOpen(true)} />
      </div>

      <AssetPickerModal
        isOpen={pickerOpen}
        onClose={() => setPickerOpen(false)}
        onSelect={handleSelectAsset}
        selectedId={selectedAssetId}
      />
    </div>
  );
}
