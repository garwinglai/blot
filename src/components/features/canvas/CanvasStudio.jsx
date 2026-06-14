"use client";

import { useState, useRef, useEffect } from "react";
import { PhotoIcon } from "@heroicons/react/24/outline";
import { useAssets } from "@/hooks";
import AssetPickerModal from "@/components/features/ads/AdCampaign/CampaignDetailPage/CreativesTab/CreativeEditableFields/fields/AssetPickerModal";
import ShapeToolbar from "./ShapeToolbar";
import TextToolbar from "./TextToolbar";
import CropControls from "./CropControls";
import useCanvasStudio from "./useCanvasStudio";
import HistoryStrip from "./HistoryStrip";
import CanvasToolbar from "./CanvasToolbar";
import CanvasActions from "./CanvasActions";
import AIEditPanel from "./AIEditPanel";
import ImageDetails from "./ImageDetails";
import GeneratingOverlay from "./GeneratingOverlay";
import EditStage from "./EditStage";

const CHECKER = "repeating-conic-gradient(#e2e2e2 0% 25%, #f2f2f2 0% 50%) 50% / 18px 18px";
const MIN_ZOOM = 0.25;
const MAX_ZOOM = 4;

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
 * X to remove it. Editing is a single instruction box — describe the change and
 * the model localizes it. In-memory session, no schema changes.
 */
export default function CanvasStudio({ seedImageUrl }) {
  const s = useCanvasStudio(seedImageUrl);
  const { rawAssets } = useAssets();
  const [pickerOpen, setPickerOpen] = useState(false);
  const [selectedAssetId, setSelectedAssetId] = useState(null);
  const stageRef = useRef(null);
  const exportRef = useRef(null); // set by the stage → returns native-res composite

  // Zoom multiplies the fit-scale. Reset to fit whenever the active image changes.
  const [zoom, setZoom] = useState(1);
  useEffect(() => {
    setZoom(1);
  }, [s.image?.id]);
  const zoomIn = () => setZoom((z) => Math.min(MAX_ZOOM, +(z * 1.25).toFixed(3)));
  const zoomOut = () => setZoom((z) => Math.max(MIN_ZOOM, +(z / 1.25).toFixed(3)));

  const handleSelectAsset = (id) => {
    const asset = (rawAssets || []).find((a) => a.id === id);
    if (asset?.url) {
      setSelectedAssetId(id);
      s.addImage(asset.url, asset.file_name || "Image");
    }
    setPickerOpen(false);
  };

  const selectedLayer = s.layers.find((l) => l.id === s.selectedLayerId) || null;

  // Flatten the live composite (base + overlays) to a native-res PNG: deselect so
  // transformer handles aren't baked in, let React + Konva redraw, then export.
  const flattenComposite = async () => {
    s.selectLayer(null);
    await new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)));
    try {
      return exportRef.current?.() || null;
    } catch {
      return null; // tainted canvas (cross-origin image without CORS)
    }
  };

  // What an AI op should act on: the flattened composite when overlays exist (so
  // the model sees exactly what the user sees), otherwise just the base url.
  const getSource = async () => {
    if (!s.image) return { url: null };
    if (!s.layers.length) return { url: s.image.url, hadLayers: false };
    const url = await flattenComposite();
    return { url, hadLayers: true, compositeUrl: url };
  };

  const aiEdit = async (prompt) => {
    const src = await getSource();
    if (!src.url) return s.setError("Couldn't include your text or shapes. Try a different image source.");
    await s.applyEdit(src.url, prompt, src);
  };
  const aiAction = async (action) => {
    const src = await getSource();
    if (!src.url) return s.setError("Couldn't include your text or shapes. Try a different image source.");
    await s.applyAction(src.url, action, src);
  };
  const aiReshape = async (ar, label) => {
    const src = await getSource();
    if (!src.url) return s.setError("Couldn't include your text or shapes. Try a different image source.");
    await s.applyReshape(src.url, ar, label, src);
  };

  // Keyboard: Cmd/Ctrl+Z undo, Cmd/Ctrl+Shift+Z redo, Delete/Backspace removes the
  // selected layer. Ignored while typing in an input so it doesn't hijack edits.
  useEffect(() => {
    const onKey = (e) => {
      const t = e.target;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) s.redo();
        else s.undo();
        return;
      }
      if ((e.key === "Delete" || e.key === "Backspace") && s.selectedLayerId) {
        e.preventDefault();
        s.removeLayer(s.selectedLayerId);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [s.undo, s.redo, s.removeLayer, s.selectedLayerId]);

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
          {/* Toolbar is always present — even at empty state — so the tools read
              as part of the surface. They're disabled until an image is added. */}
          <div className="flex items-center gap-2 shrink-0">
            <CanvasToolbar
              mode={s.mode}
              busy={!!s.busy}
              disabled={!s.image}
              onZoomIn={zoomIn}
              onZoomOut={zoomOut}
              canZoomIn={zoom < MAX_ZOOM}
              canZoomOut={zoom > MIN_ZOOM}
              onUndo={s.undo}
              onRedo={s.redo}
              canUndo={s.canUndo}
              canRedo={s.canRedo}
              onCrop={s.enterCrop}
              onAddText={s.addText}
              onAddShape={s.addShape}
              onApplyCrop={s.commitCrop}
              onCancelCrop={s.cancelCrop}
            />
            {s.image && (
              <CanvasActions
                imageUrl={s.image.url}
                name={s.image.label}
                hasLayers={s.layers.length > 0}
                resolveImage={flattenComposite}
              />
            )}
          </div>

          <div className="flex-1 min-h-0 relative">
            {/* Crop aspect bar — vertical, left, while cropping. */}
            {s.mode === "crop" && (
              <div className="absolute left-2 top-1/2 -translate-y-1/2 z-20">
                <CropControls onPick={s.setCropAspect} />
              </div>
            )}
            {/* Style tool — an icon-only vertical bar pinned to the left while a
                layer is selected. Both text and shapes use the same chrome. */}
            {selectedLayer && selectedLayer.type === "shape" && (
              <div className="absolute left-2 top-1/2 -translate-y-1/2 z-20">
                <ShapeToolbar
                  layer={selectedLayer}
                  onStyleChange={(patch) => s.updateLayerStyle(selectedLayer.id, patch)}
                  onOpacityChange={(v) => s.updateLayerOpacity(selectedLayer.id, v)}
                  onDelete={() => s.removeLayer(selectedLayer.id)}
                />
              </div>
            )}
            {selectedLayer && selectedLayer.type === "text" && (
              <div className="absolute left-2 top-1/2 -translate-y-1/2 z-20">
                <TextToolbar
                  layer={selectedLayer}
                  onStyleChange={(patch) => s.updateLayerStyle(selectedLayer.id, patch)}
                  brandFonts={[]}
                  onDelete={() => s.removeLayer(selectedLayer.id)}
                />
              </div>
            )}
            {s.image ? (
              <EditStage
                image={s.image}
                mode={s.mode}
                cropRect={s.cropRect}
                onCropChange={s.setCropRect}
                layers={s.layers}
                selectedLayerId={s.selectedLayerId}
                onSelectLayer={s.selectLayer}
                onTransformLayer={s.updateLayerTransform}
                onTextChange={s.updateLayerText}
                stageRef={stageRef}
                exportRef={exportRef}
                zoom={zoom}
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
            {/* Editing — a new image is on the way. Cover the canvas with a
                loading state (+ honest elapsed timer) so the user knows the
                result is coming. */}
            {s.busy === "editing" && <GeneratingOverlay />}
          </div>
        </div>

        {/* Right side panel — AI edit, with image details pinned to the bottom. */}
        <div className="shrink-0 w-[244px] flex flex-col overflow-y-auto border-l border-slate/15 pl-3">
          <AIEditPanel hasImage={!!s.image} busy={s.busy} error={s.error} onApply={aiEdit} onAction={aiAction} onReshape={aiReshape} />
          {s.image && <ImageDetails image={s.image} onSelectBase={s.selectOrAddBase} onRename={s.renameImage} />}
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
