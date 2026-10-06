"use client";

import { useState, useRef, useEffect } from "react";
import { useAssets } from "@/hooks";
import AssetPickerModal from "@/components/features/ads/AdCampaign/CampaignDetailPage/CreativesTab/CreativeEditableFields/fields/AssetPickerModal";
import useCanvasStudio from "./useCanvasStudio";
import useStudioSession from "./useStudioSession";
import useUpdateCreative from "./useUpdateCreative";
import { brushSize, markBox } from "./brushMark";
import { brushMaskImage } from "./brushMaskImage";
import StudioHeader from "./StudioHeader";
import StageArea from "./StageArea";
import MoreMenu from "./MoreMenu";
import EditThread from "./EditThread";
import EditComposer from "./EditComposer";
import QuickEdits from "./QuickEdits";

/**
 * The image editor, AI first. The picture on the left; on the right, the edit
 * history as a short conversation and a prompt box. Two hands-on tools stay:
 * Crop, and the Brush, which marks an area so "remove this" or "add text here"
 * has somewhere to point. Everything else is a sentence.
 */
export default function CanvasStudio({ seedImageUrl, seedAssetId, chatEdit = null, adEdit = null, proposalEdit = null, onClose }) {
  const s = useCanvasStudio();
  const { rawAssets, isLoading: assetsLoading } = useAssets();
  const { source, setSource, restoring, hasEdits } = useStudioSession({ s, seedImageUrl, seedAssetId, rawAssets, assetsLoading });
  // One asset picker, two jobs: null | "add" (append to this session) | "reference".
  const [pickerMode, setPickerMode] = useState(null);
  // The reference is held as an asset id: asset urls are signed and rotate.
  const [referenceAssetId, setReferenceAssetId] = useState(null);
  const [pending, setPending] = useState(null); // the ask being worked on, for the thread
  const stageRef = useRef(null);
  const exportRef = useRef(null);
  const referenceUrl = referenceAssetId ? (rawAssets || []).find((a) => a.id === referenceAssetId)?.url || null : null;

  // Flatten what's on screen (crop and any old overlays) to a native-res image.
  const flatten = async (opts) => {
    await new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)));
    try { return exportRef.current?.(opts) || null; } catch { return null; } // tainted canvas
  };
  const updater = useUpdateCreative({ chatEdit, adEdit, proposalEdit, image: s.image, source, flatten, setError: s.setError, onClose });

  // What an AI op acts on: the flattened composite when there's a crop or old
  // overlays, so the model sees exactly what the user sees; else the base url.
  const getSource = async () => (s.layers.length > 0 || s.crop ? flatten() : s.image?.url || null);
  const runAi = async (op) => {
    if (s.mode === "crop") s.exitCrop();
    const url = await getSource();
    if (!url) { s.setError("Couldn't include your edits. Try a different image source."); return false; }
    return op(url);
  };
  // The brush mark rides along three ways: a marked copy the model sees, where
  // it sits in words, and the stroke itself so only that edit is pasted back.
  const currentMark = async () => {
    if (!s.strokes.length || !s.image) return null;
    const view = s.crop || { x: 0, y: 0, width: s.image.width, height: s.image.height };
    const size = brushSize(view);
    const markedImageUrl = await flatten({ marked: true });
    return markedImageUrl
      ? { markedImageUrl, markBox: markBox(s.strokes, view, size), maskImageUrl: brushMaskImage(s.strokes, view, size) }
      : null;
  };
  const send = async (text) => {
    const mark = await currentMark();
    setPending({ text, marked: !!mark });
    try { return await runAi((url) => s.applyEdit(url, text, referenceUrl, mark)); } finally { setPending(null); }
  };
  const quick = (label, op) => async () => {
    setPending({ text: label });
    try { await runAi(op); } finally { setPending(null); }
  };

  const handleSelectAsset = (id) => {
    const asset = (rawAssets || []).find((a) => a.id === id);
    const mode = pickerMode;
    setPickerMode(null);
    if (!asset?.url) return;
    if (mode === "reference") setReferenceAssetId(id);
    else if (!source.assetId && !source.url) setSource({ assetId: id, url: asset.url }); // first image when opened blank
    else s.addImage(asset.url, asset.file_name || "Image");
  };

  // ⌘Z undoes (a brush stroke first, while brushing); Enter/Esc finish a crop;
  // Esc leaves the brush. Ignored while typing.
  useEffect(() => {
    const onKey = (e) => {
      const t = e.target;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      const undoKey = (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z";
      if (s.mode === "crop") {
        if (e.key === "Enter") { e.preventDefault(); s.exitCrop(); }
        else if (e.key === "Escape") { e.preventDefault(); s.cancelCrop(); }
      } else if (s.mode === "brush" && e.key === "Escape") {
        e.preventDefault(); s.exitBrush();
      } else if (undoKey && s.mode === "brush" && s.strokes.length && !e.shiftKey) {
        e.preventDefault(); s.undoStroke();
      } else if (undoKey) {
        e.preventDefault();
        if (e.shiftKey) s.redo(); else s.undo();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [s.mode, s.strokes.length, s.undo, s.redo, s.exitCrop, s.cancelCrop, s.exitBrush, s.undoStroke]);

  const editing = !!(chatEdit || adEdit || proposalEdit);
  const idx = s.history.findIndex((e) => e.id === s.image?.id);
  const working = !!s.busy || updater.updating;
  const noImage = !s.image || working;

  return (
    <div className="h-full flex flex-col overflow-hidden">
      <StudioHeader
        title={editing ? "Edit creative" : "Canvas"}
        subtitle={s.history.length > 1 && idx >= 0 ? `Version ${idx + 1} of ${s.history.length}` : null}
        tools={{
          mode: s.mode, disabled: noImage, canUndo: s.canUndo && !working, canRedo: s.canRedo && !working,
          onUndo: s.undo, onRedo: s.redo,
          onBrush: () => (s.mode === "brush" ? s.exitBrush() : s.enterBrush()),
          onCrop: () => (s.mode === "crop" ? s.exitCrop() : s.enterCrop()),
        }}
        menu={<MoreMenu image={s.image} resolveImage={() => (hasEdits ? flatten() : null)} onAddImage={() => setPickerMode("add")} disabled={restoring || working} />}
        primary={updater.canUpdate ? {
          label: updater.updating ? "Saving…" : "Use this version",
          onClick: updater.update,
          disabled: working || !hasEdits,
        } : null}
      />

      <div className="flex-1 min-h-0 flex flex-col md:flex-row">
        <StageArea s={s} restoring={restoring} onPickImage={() => setPickerMode("add")} stageRef={stageRef} exportRef={exportRef} />
        <div className="shrink-0 w-full md:w-[340px] h-[45%] md:h-auto flex flex-col min-h-0 border-t md:border-t-0 md:border-l border-slate/15">
          <EditThread history={s.history} currentId={s.image?.id} onSelect={s.selectThumb} pending={pending} />
          <div className="shrink-0 px-3.5 pt-2.5 pb-3.5 border-t border-slate/15 space-y-2">
            {s.error && <p className="text-[12px] text-apricot-deep">{s.error}</p>}
            {!s.strokes.length && (
              <QuickEdits
                disabled={noImage}
                onAction={(action, label) => quick(label, (url) => s.applyAction(url, action))()}
                onReshape={(ar, label) => quick(label, (url) => s.applyReshape(url, ar))()}
              />
            )}
            <EditComposer
              disabled={!s.image}
              busy={working}
              marked={s.strokes.length > 0}
              onClearMark={s.clearStrokes}
              referenceUrl={referenceUrl}
              onPickReference={() => setPickerMode("reference")}
              onClearReference={() => setReferenceAssetId(null)}
              onSend={send}
            />
          </div>
        </div>
      </div>

      <AssetPickerModal
        isOpen={!!pickerMode}
        onClose={() => setPickerMode(null)}
        onSelect={handleSelectAsset}
        selectedId={pickerMode === "reference" ? referenceAssetId : null}
        only={pickerMode === "reference" ? "image" : null}
      />
    </div>
  );
}
