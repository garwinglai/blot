"use client";

import { useState, useRef, useEffect, useMemo } from "react";
import { PhotoIcon, XMarkIcon } from "@heroicons/react/24/outline";
import { useAssets } from "@/hooks";
import { useCanvasSession } from "@/hooks/canvas/useCanvasSession";
import { useBrandKit } from "@/hooks/brand/useBrandKit";
import { brandColors, brandFonts, brandInk } from "@/lib/brand/brandStyle";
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

// Stable per-source key for autosave: the asset id when known, else the URL's
// storage path (which survives signed-URL rotation).
function sourceKeyFor(assetId, url) {
  if (assetId) return assetId;
  if (!url) return null;
  try {
    return new URL(url).pathname;
  } catch {
    return url;
  }
}

const isRemote = (e) => e && typeof e.url === "string" && !e.url.startsWith("data:");

// Persistable snapshot: the images (each with its own layers + crop) and the
// active id. Defensive filter drops any data-URL entry to keep rows lean.
function serializeSession(images, activeId) {
  const kept = (images || []).filter(isRemote);
  if (!kept.length) return null;
  const active = kept.some((i) => i.id === activeId) ? activeId : kept[kept.length - 1].id;
  return { doc: { activeId: active }, gallery: kept };
}

// On restore, re-point any image that was the source to the fresh signed URL.
function repoint(restored, oldUrl, newUrl) {
  if (!oldUrl || !newUrl || oldUrl === newUrl) return restored;
  const swap = (e) => (e && e.url === oldUrl ? { ...e, url: newUrl } : e);
  return { doc: restored.doc, gallery: (restored.gallery || []).map(swap) };
}

function AddImageButton({ onClick, disabled }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="shrink-0 inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[13px] font-medium rounded-md bg-plum text-cream hover:bg-plum/90 transition-colors disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-plum"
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
export default function CanvasStudio({ seedImageUrl, seedAssetId, chatEdit = null, adEdit = null, proposalEdit = null, onClose }) {
  // The brand's own type and palette, so text added here matches the ads this
  // editor opens. The font picker was already plumbed all the way to FontField
  // and fed a hardcoded empty array, and a new text layer landed as black Inter
  // on an ad built in the brand's colours.
  const { colors: rawColors, typography } = useBrandKit();
  const fonts = useMemo(() => brandFonts(typography), [typography]);
  const palette = useMemo(() => brandColors(rawColors), [rawColors]);
  const brandStyle = useMemo(
    () => ({ font: fonts[0] ? `${fonts[0]}, sans-serif` : null, ink: brandInk(rawColors) }),
    [fonts, rawColors],
  );

  const s = useCanvasStudio({ brandStyle });
  const { rawAssets, isLoading: assetsLoading, updateGeneratedImageUrl, saveGeneratedImage, refetch: refetchAssets } = useAssets();
  // One asset picker, two jobs: null | "add" (append to this session) |
  // "reference" (the image AI edits get to look at). The mode decides what a
  // pick does, so there's a single modal instance rather than two.
  const [pickerMode, setPickerMode] = useState(null);
  const [selectedAssetId, setSelectedAssetId] = useState(null);
  // Set while committing an edited image back onto the chat card it came from.
  const [updatingCreative, setUpdatingCreative] = useState(false);
  // The "editing this creative only" note can be dismissed once the user gets it.
  const [noteDismissed, setNoteDismissed] = useState(false);
  // Optional reference image for AI edits, held as an ASSET ID rather than a
  // url: asset urls are signed and rotate, and resolving through the assets
  // cache means the edit always sends a url that's still valid. Session-scoped —
  // it rides along with every edit until the user removes it or closes canvas.
  const [referenceAssetId, setReferenceAssetId] = useState(null);
  const stageRef = useRef(null);
  const exportRef = useRef(null); // set by the stage → returns native-res composite

  // The source image this canvas session belongs to. Seeded from the panel; in a
  // blank-opened panel it's set when the user picks the first image.
  const [source, setSource] = useState(() => ({ assetId: seedAssetId || null, url: seedImageUrl || null }));
  // On refresh only the asset id survives (URLs are signed) — recover it from assets.
  const resolvedSeedUrl = source.url || (source.assetId ? (rawAssets || []).find((a) => a.id === source.assetId)?.url : null);
  const sessionKey = sourceKeyFor(source.assetId, resolvedSeedUrl);
  const { session, isLoading: sessionLoading, saveSession } = useCanvasSession(sessionKey);

  const hydratedRef = useRef(null);
  const seededRef = useRef(null);
  const [gaveUp, setGaveUp] = useState(false); // restore done but nothing to show (e.g. deleted asset)
  useEffect(() => { setGaveUp(false); }, [sessionKey]);

  // Show the seed image immediately — DON'T wait on the session fetch. This is
  // the hot path: most opens have no saved session, so blocking the image
  // download behind that round-trip just adds dead time. seedImage is race-safe,
  // so if a saved session does come back (below) it hydrates over this cleanly.
  useEffect(() => {
    if (!resolvedSeedUrl || seededRef.current === sessionKey) return;
    seededRef.current = sessionKey;
    s.seedImage(resolvedSeedUrl, "Original");
  }, [resolvedSeedUrl, sessionKey, s.seedImage]);

  // Restore in parallel: once the session fetch resolves, a saved session (with
  // edits) replaces the bare seed — saved edits still win. No session → keep the
  // seed. Runs once per source key.
  useEffect(() => {
    if (!sessionKey || sessionLoading || hydratedRef.current === sessionKey) return;
    if (session?.gallery?.length) {
      hydratedRef.current = sessionKey;
      s.hydrate(repoint({ doc: session.doc, gallery: session.gallery }, session.source_image_url, resolvedSeedUrl));
    } else if (resolvedSeedUrl) {
      // Seed effect already showed it; mark hydration settled so autosave runs.
      hydratedRef.current = sessionKey;
    } else if (!assetsLoading) {
      // No saved session and the source URL can't be resolved (e.g. deleted asset).
      hydratedRef.current = sessionKey;
      setGaveUp(true);
    }
    // else: source URL not resolved yet — wait for assets to load.
  }, [sessionKey, sessionLoading, session, resolvedSeedUrl, assetsLoading, s.hydrate]);

  // Restoring: we have a source to load but the image isn't on the canvas yet and
  // we haven't given up. Shows a loading state instead of the empty "add image".
  const restoring = !s.image && !!sessionKey && !gaveUp;

  // Autosave (debounced). Only after restore has settled, and only once there are
  // real edits — viewing an image shouldn't create a row. Writes editing state
  // only; the source asset is never touched.
  const snapshot = useMemo(() => serializeSession(s.history, s.activeId), [s.history, s.activeId]);
  const hasEdits = (s.history?.length || 0) > 1 || (s.history || []).some((i) => (i.layers?.length || 0) > 0 || i.crop);
  useEffect(() => {
    if (!sessionKey || sessionLoading || hydratedRef.current !== sessionKey) return;
    if (!snapshot || !hasEdits) return;
    const t = setTimeout(() => {
      saveSession({ sourceImageUrl: resolvedSeedUrl, doc: snapshot.doc, gallery: snapshot.gallery });
    }, 800);
    return () => clearTimeout(t);
  }, [snapshot, hasEdits, sessionKey, sessionLoading, resolvedSeedUrl, saveSession]);

  // Zoom multiplies the fit-scale. Reset to fit whenever the active image — or the
  // applied crop (which changes the visible area) — changes.
  const [zoom, setZoom] = useState(1);
  useEffect(() => {
    setZoom(1);
  }, [s.image?.id, s.crop]);
  const zoomIn = () => setZoom((z) => Math.min(MAX_ZOOM, +(z * 1.25).toFixed(3)));
  const zoomOut = () => setZoom((z) => Math.max(MIN_ZOOM, +(z / 1.25).toFixed(3)));

  const referenceUrl = referenceAssetId
    ? (rawAssets || []).find((a) => a.id === referenceAssetId)?.url || null
    : null;

  const handleSelectAsset = (id) => {
    const asset = (rawAssets || []).find((a) => a.id === id);
    if (pickerMode === "reference") {
      if (asset?.url) setReferenceAssetId(id);
      setPickerMode(null);
      return;
    }
    if (asset?.url) {
      setSelectedAssetId(id);
      if (!source.assetId && !source.url) {
        // First image when opened blank becomes the source — the effect then
        // seeds it or restores its saved session.
        setSource({ assetId: id, url: asset.url });
      } else {
        s.addImage(asset.url, asset.file_name || "Image"); // additional image in this session
      }
    }
    setPickerMode(null);
  };

  const selectedLayer = s.layers.find((l) => l.id === s.selectedLayerId) || null;

  // The prompt the SOURCE asset was generated from, for images opened out of the
  // library (their generation happened in an earlier session, so the canvas entry
  // carries no prompt). Scoped to the seed image itself — once the user edits or
  // adds another image, that entry's own prompt applies instead.
  const sourceAssetPrompt =
    s.image && resolvedSeedUrl && s.image.url === resolvedSeedUrl && source.assetId
      ? (rawAssets || []).find((a) => a.id === source.assetId)?.generation_prompt || null
      : null;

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

  // What an AI op should act on: the flattened composite when there are overlays
  // OR a crop (so the model sees exactly what the user sees), else the base url.
  const getSource = async () => {
    if (!s.image) return { url: null };
    const hasEdits = s.layers.length > 0 || !!s.crop;
    if (!hasEdits) return { url: s.image.url, composite: false };
    const url = await flattenComposite();
    return { url, composite: true, compositeUrl: url };
  };

  // Commit a pending crop before any AI op so the source reflects it.
  const runAi = async (op) => {
    if (s.mode === "crop") s.exitCrop();
    const src = await getSource();
    if (!src.url) return s.setError("Couldn't include your edits. Try a different image source.");
    await op(src);
  };
  const aiEdit = (prompt) => runAi((src) => s.applyEdit(src.url, prompt, referenceUrl));
  const aiAction = (action) => runAi((src) => s.applyAction(src.url, action));
  const aiReshape = (ar) => runAi((src) => s.applyReshape(src.url, ar));

  // Opened from an Edit button to commit the edited composite back onto the
  // creative it came from — either a chat creative card (chatEdit) or an ad in
  // the Creatives editor (adEdit). Flatten the composite (base + text/shapes +
  // crop), persist, then close.
  const canUpdateCreative = !!(
    ((chatEdit?.messageId && chatEdit?.entryId) ||
      (adEdit?.planId && Number.isInteger(adEdit?.adIndex)) ||
      (proposalEdit?.planId && proposalEdit?.messageId)) &&
    s.image
  );
  const handleUpdateCreative = async () => {
    if (!canUpdateCreative || updatingCreative) return;
    setUpdatingCreative(true);
    try {
      if (s.mode === "crop") s.exitCrop();
      const dataUrl = await flattenComposite();
      if (!dataUrl) {
        s.setError("Couldn't read the edited image. Try a different image source.");
        return;
      }

      // Proposal edit: the image is a suggestion on an approval card, not the
      // ad's image. Save it to the library (bind: false leaves the ad alone) and
      // hand it back to the card, which swaps it into the row the user is still
      // deciding on. Approving the card is what puts it on the ad.
      if (proposalEdit?.planId) {
        const r = await fetch(`/api/cohort-drafts/${proposalEdit.planId}/edit-image`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ad_index: proposalEdit.adIndex,
            image_data_url: dataUrl,
            bind: false,
            edit_prompt: s.image?.prompt || null,
            source_asset_id: source.assetId || null,
          }),
        });
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(d?.error || `Update failed (${r.status})`);
        await refetchAssets?.();
        if (typeof window !== "undefined") {
          window.dispatchEvent(new CustomEvent("blot:proposal-image-edited", {
            detail: {
              messageId: proposalEdit.messageId,
              changeIndex: proposalEdit.changeIndex,
              cardIndex: proposalEdit.cardIndex ?? null,
              assetId: d.asset?.id,
              url: d.asset?.url,
            },
          }));
        }
        onClose?.();
        return;
      }

      // Ad-image edit: save a NEW asset and point the ad at it (the original
      // asset stays in the library — no overwrite). Then refresh the assets
      // cache and fire an event so the Creatives editor re-renders with the new
      // image via its cohort-draft SWR.
      if (adEdit?.planId) {
        const r = await fetch(`/api/cohort-drafts/${adEdit.planId}/edit-image`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ad_index: adEdit.adIndex,
            // Carousel: rebind ONE card instead of the ad's single asset.
            ...(Number.isInteger(adEdit.cardIndex) ? { card_index: adEdit.cardIndex } : {}),
            image_data_url: dataUrl,
            // Provenance for the new asset: the AI instruction that produced this
            // image (null for a pure crop / text overlay) and the asset it came
            // from, so the details panel can link back to the original.
            edit_prompt: s.image?.prompt || null,
            source_asset_id: source.assetId || null,
          }),
        });
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(d?.error || `Update failed (${r.status})`);
        await refetchAssets?.();
        if (typeof window !== "undefined") {
          window.dispatchEvent(new CustomEvent("blot:ad-image-updated", {
            detail: { planId: adEdit.planId, adIndex: adEdit.adIndex, draft: d.draft },
          }));
        }
        onClose?.();
        return;
      }

      const res = await updateGeneratedImageUrl({
        message_id: chatEdit.messageId,
        entry_id: chatEdit.entryId,
        image_data_url: dataUrl,
        // These are new pixels, so the entry's old prompt no longer explains
        // them. When the canvas edit carried an AI instruction, it becomes the
        // entry's prompt (the previous one is kept as edited_from_prompt).
        edit_prompt: s.image?.prompt || null,
      });
      // Opened from a chat creative card (saveToAssets): "Update creative" IS
      // the user's keep decision — they opened the canvas, did the work, and
      // committed it — so unlike a plain generation it does land a real,
      // referenceable asset in the library. update-generated swapped entry.url
      // to the edited bytes, so save-generated promotes that same image and
      // stamps saved_to_asset_id.
      if (chatEdit.saveToAssets && res?.url) {
        await saveGeneratedImage({
          message_id: chatEdit.messageId,
          entry_id: chatEdit.entryId,
          url: res.url,
          derivation_type: chatEdit.derivation_type,
          source_asset_id: chatEdit.source_asset_id || null,
          file_name: chatEdit.file_name || null,
          // These are NEW pixels. If the user saved the card BEFORE editing it,
          // the entry still carries that asset id and save-generated would hand
          // back the pre-edit asset, leaving the edit out of the library with no
          // way to save it. This tells the route to save a fresh asset (parented
          // to the old one) and re-point the entry at it.
          replace_saved: true,
        });
      }
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("blot:generation-complete"));
      }
      // Close the modal — the edited creative now lives on the chat card.
      onClose?.();
    } catch (e) {
      s.setError(e?.message || "Couldn't update the creative.");
    } finally {
      setUpdatingCreative(false);
    }
  };

  // Keyboard: Cmd/Ctrl+Z undo, +Shift redo; Enter commits a crop, Esc cancels it;
  // Delete/Backspace removes the selected layer. Ignored while typing in an input.
  useEffect(() => {
    const onKey = (e) => {
      const t = e.target;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      if (s.mode === "crop") {
        if (e.key === "Enter") { e.preventDefault(); s.exitCrop(); }
        else if (e.key === "Escape") { e.preventDefault(); s.cancelCrop(); }
        return;
      }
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
  }, [s.undo, s.redo, s.removeLayer, s.selectedLayerId, s.mode, s.exitCrop, s.cancelCrop]);

  return (
    <div className="h-full flex flex-col gap-2.5 p-3 overflow-hidden">
      {/* Header — title + what the canvas is for. pr-9 keeps the copy clear of
          the panel's top-right close (X) button. */}
      <div className="shrink-0 pr-9">
        <h2 className="text-base font-semibold text-ink">{chatEdit || adEdit ? "Edit creative" : "Canvas"}</h2>
        <p className="text-[12px] text-slate/70 leading-snug mt-0.5">
          Fine-tune a single image — add or rework text, remove backgrounds, and edit specific spots. For larger generations, use chat.
        </p>
      </div>

      {/* Editing a chat creative: this is an isolated canvas for just that image.
          Reassure the user their own workspace is safe and one click away.
          Dismissible — they only need to read it once. */}
      {(chatEdit || adEdit) && !noteDismissed && (
        <div className="shrink-0 flex items-start gap-2 rounded-lg bg-plum/8 border border-plum/15 px-3 py-2 text-[12px] text-ink/80 leading-snug">
          <span className="min-w-0">
            You're editing this creative. Save it back to the ad with Update creative, or close to discard your changes.
          </span>
          <button
            type="button"
            onClick={() => setNoteDismissed(true)}
            aria-label="Dismiss"
            className="shrink-0 -mr-1 -mt-0.5 p-0.5 rounded text-ink/50 hover:text-ink hover:bg-plum/10 transition-colors"
          >
            <XMarkIcon className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Body — canvas on the left, AI edit on the right. */}
      <div className="flex-1 min-h-0 flex gap-3">
        <div className="flex-1 min-w-0 flex flex-col gap-2.5">
          {/* Toolbar is always present — even at empty state — so the tools read
              as part of the surface. They're disabled until an image is added.
              When opened from a chat creative, "Update creative" sits at the far
              right so committing the edit back is the obvious final step. */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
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
                onCrop={() => (s.mode === "crop" ? s.exitCrop() : s.enterCrop())}
                onAddText={s.addText}
                onAddShape={s.addShape}
              />
            </div>
            {/* Keeping the image: Download, Save, then Update creative — the
                further right, the further the file travels. */}
            <div className="flex items-center gap-1.5 shrink-0">
              {s.image && (
                <CanvasActions
                  imageUrl={s.image.url}
                  name={s.image.label}
                  hasEdits={s.layers.length > 0 || !!s.crop}
                  resolveImage={flattenComposite}
                />
              )}
              {canUpdateCreative && (
                <button
                  type="button"
                  onClick={handleUpdateCreative}
                  disabled={updatingCreative || !!s.busy}
                  className="shrink-0 text-[13px] font-medium px-3 py-1.5 rounded-md bg-plum text-cream hover:bg-plum/90 transition-colors disabled:opacity-60 disabled:cursor-wait"
                >
                  {updatingCreative ? "Updating…" : "Update creative"}
                </button>
              )}
            </div>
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
                  brandFonts={fonts}
                  palette={palette}
                  onDelete={() => s.removeLayer(selectedLayer.id)}
                />
              </div>
            )}
            {s.image ? (
              <EditStage
                image={s.image}
                mode={s.mode}
                cropRect={s.cropRect}
                crop={s.crop}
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
            ) : restoring ? (
              <div
                className="w-full h-full rounded-xl flex flex-col items-center justify-center gap-3 text-slate/70"
                style={{ background: CHECKER }}
              >
                <div className="w-8 h-8 rounded-full border-2 border-slate/20 border-t-plum animate-spin" />
                <span className="text-sm font-medium">Loading your canvas…</span>
              </div>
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

        {/* Right side panel — AI edit stays put, image details take the leftover
            height and scroll on their own. The whole column used to scroll, so a
            long prompt on the active image pushed the instruction box and Apply
            button off the top. The outer overflow is only a safety net for a
            viewport too short for the AI panel itself. */}
        <div className="shrink-0 w-[244px] flex flex-col min-h-0 overflow-y-auto border-l border-slate/15 pl-3">
          <AIEditPanel
            hasImage={!!s.image}
            busy={s.busy}
            error={s.error}
            onApply={aiEdit}
            onAction={aiAction}
            onReshape={aiReshape}
            referenceUrl={referenceUrl}
            onPickReference={() => setPickerMode("reference")}
            onClearReference={() => setReferenceAssetId(null)}
          />
          {s.image && (
            <ImageDetails
              image={s.image}
              assetPrompt={sourceAssetPrompt}
              onSelectBase={s.selectOrAddBase}
              onRename={s.renameImage}
            />
          )}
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
        {/* Same gate as the toolbar: nothing can be added while the canvas is
            still restoring or an AI edit is in flight. */}
        <AddImageButton onClick={() => setPickerMode("add")} disabled={restoring || !!s.busy || updatingCreative} />
      </div>

      <AssetPickerModal
        isOpen={!!pickerMode}
        onClose={() => setPickerMode(null)}
        onSelect={handleSelectAsset}
        selectedId={pickerMode === "reference" ? referenceAssetId : selectedAssetId}
        only={pickerMode === "reference" ? "image" : null}
      />
    </div>
  );
}
