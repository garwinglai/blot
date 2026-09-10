"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { PhotoIcon, DocumentIcon, ChevronDownIcon, PlayIcon, PencilSquareIcon, CheckIcon } from "@heroicons/react/24/outline";
import { Modal, Button, IconButton, MenuItem, PromptDetail } from "@/components/ui";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { PREVIEW_MODAL_HEIGHT, PREVIEW_FOOTER_HEIGHT } from "@/constants/imagePreview";

const CARD_CATEGORIES = [
  { value: "logo", label: "Logo" },
  { value: "product", label: "Product" },
  { value: "lifestyle", label: "Lifestyle" },
  // A real, identifiable person from this business — the owner, the team,
  // someone at work. Ads that depict "the owner" can only be built when one of
  // these exists, so tagging it here is what unlocks them.
  { value: "people", label: "People" },
  { value: "general", label: "General" },
];

// Shapes past these are a broken file, not a format. Uploads run from 9:16
// stories (0.5625) to wide 1.91:1 banners and letterboxed logos, so anything
// outside is clamped rather than trusted — one 1×4000px tracking pixel would
// otherwise draw a card three screens tall and push the whole column off screen.
const MIN_RATIO = 0.5;
const MAX_RATIO = 2;

const gcd = (a, b) => (b ? gcd(b, a % b) : a);

// Reduce W×H to a clean ratio label. Snaps to a simple integer ratio when the
// reduced sides stay small (16:9, 4:5); otherwise falls back to a decimal so we
// never show something like 1031:617.
function aspectLabel(w, h) {
  if (!w || !h) return null;
  const d = gcd(w, h) || 1;
  const rw = w / d;
  const rh = h / d;
  if (rw <= 32 && rh <= 32) return `${rw}:${rh}`;
  return `${(w / h).toFixed(2)}:1`;
}

// Human file-type label: prefer the name's extension, fall back to the mime
// subtype. "photo.png" -> "PNG", "image/svg+xml" -> "SVG".
function fileTypeLabel(name, mimeType) {
  const ext = name?.includes(".") ? name.split(".").pop() : null;
  if (ext && ext.length <= 5) return ext.toUpperCase();
  const sub = mimeType?.split("/")[1];
  if (sub) return sub.split("+")[0].toUpperCase();
  return "—";
}

// Stacked label/value cell for the details grid. Hidden when there's no value.
function DetailItem({ label, value }) {
  if (!value) return null;
  return (
    <div className="min-w-0">
      <dt className="text-[10px] uppercase tracking-wide text-slate">{label}</dt>
      <dd className="text-xs text-ink truncate">{value}</dd>
    </div>
  );
}

export default function AssetCardCompact({ asset, onRename, onCategoryChange, selected, onToggleSelect }) {
  const { openCanvasModal } = useWorkspace();
  const [showCategoryMenu, setShowCategoryMenu] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const [dims, setDims] = useState(null);
  const [ratio, setRatio] = useState(null);
  const [isEditing, setIsEditing] = useState(false);
  const [editValue, setEditValue] = useState("");
  const menuRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => {
    if (!showCategoryMenu) return;
    const fn = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) setShowCategoryMenu(false);
    };
    document.addEventListener("mousedown", fn);
    return () => document.removeEventListener("mousedown", fn);
  }, [showCategoryMenu]);

  useEffect(() => {
    if (isEditing && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [isEditing]);

  /**
   * ⚠️ THE SHAPE IS MEASURED FROM THE FILE, BECAUSE NOTHING SENDS IT. The assets
   * API returns urls, names and sizes and no dimensions (see
   * transformAssetForDisplay), so the only honest source for "is this 1:1, 4:5 or
   * 16:9" is the decoded image itself.
   *
   * ⚠️ MEASURED THROUGH A REF CALLBACK AS WELL AS onLoad. A cached image can be
   * complete before React attaches the handler, and onLoad never fires for it —
   * so scrolling back up a column would leave already-seen cards stuck at the
   * placeholder square.
   */
  const measureImage = useCallback((el) => {
    if (!el?.naturalWidth || !el.naturalHeight) return;
    // Already decoded, so the fade-in's onLoad may be the one that never fires.
    el.classList.replace("opacity-0", "opacity-100");
    const raw = el.naturalWidth / el.naturalHeight;
    setRatio(Math.min(MAX_RATIO, Math.max(MIN_RATIO, raw)));
  }, []);

  const measureVideo = useCallback((el) => {
    if (!el?.videoWidth || !el.videoHeight) return;
    const raw = el.videoWidth / el.videoHeight;
    setRatio(Math.min(MAX_RATIO, Math.max(MIN_RATIO, raw)));
  }, []);

  const handleNameClick = useCallback((e) => {
    e.stopPropagation();
    setIsEditing(true);
    setEditValue(asset.name || "");
  }, [asset.name]);

  const handleNameSave = useCallback(async () => {
    const trimmed = editValue?.trim() || "";
    if (!trimmed || trimmed === asset.name) {
      setIsEditing(false);
      setEditValue("");
      return;
    }
    try {
      await onRename?.(asset.id, trimmed);
      setIsEditing(false);
      setEditValue("");
    } catch {
      alert("Failed to rename");
    }
  }, [asset.id, asset.name, editValue, onRename]);

  const handleNameCancel = useCallback(() => {
    setIsEditing(false);
    setEditValue(asset.name || "");
  }, [asset.name]);

  const handleNameKeyDown = useCallback(
    (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        handleNameSave();
      } else if (e.key === "Escape") {
        e.preventDefault();
        handleNameCancel();
      }
    },
    [handleNameSave, handleNameCancel]
  );

  const handleCategoryChange = async (newCategory) => {
    setShowCategoryMenu(false);
    try {
      await onCategoryChange(asset.id, newCategory);
    } catch {
      alert("Failed to update category");
    }
  };

  const isImage = asset.type === "image";
  const isVideo = asset.type === "video";
  const currentCategory = asset.isLogo ? "logo" : (asset.assetCategory || "general");

  // Open this image in the Canvas studio (modal) for AI editing.
  const handleEdit = useCallback(
    (e) => {
      e?.stopPropagation();
      if (!isImage || !asset.url) return;
      setShowPreview(false);
      openCanvasModal({ imageUrl: asset.url, assetId: asset.id });
    },
    [isImage, asset.url, asset.id, openCanvasModal]
  );

  const handleToggleSelect = useCallback(
    (e) => {
      e.stopPropagation();
      onToggleSelect?.(asset.id);
    },
    [asset.id, onToggleSelect]
  );

  // Videos drag into chat too — Blot can review one (critique_creative reads it
  // on a model that can watch video). `isVideo` rides along so the chat row
  // renders a <video> instead of a broken <img>, and so the composer can label
  // it. It is a UI hint only: the server re-resolves media type by asset id.
  const handleDragStart = (e) => {
    if ((!isImage && !isVideo) || !asset.url) return;
    e.dataTransfer.setData(
      "application/json",
      JSON.stringify({ id: asset.id, url: asset.url, name: asset.name, isVideo }),
    );
    e.dataTransfer.effectAllowed = "copy";
    e.dataTransfer.setData("text/plain", `@${asset.name}`);
  };

  return (
    <div
      className={`flex flex-col rounded-lg group overflow-visible ${showCategoryMenu ? "relative z-[100]" : ""}`}
    >
      {/* Square until the bytes land. A placeholder is unavoidable — the shape is
          not knowable before the decode — and 1:1 is the shape most uploads
          actually are, so it is the guess that moves the fewest cards on arrival.
          Documents have no shape to measure and stay square for good. */}
      <div
        style={{ aspectRatio: ratio ?? 1 }}
        className={`relative bg-silver/30 rounded-lg overflow-visible ${
          (isImage || isVideo) && asset.url ? "cursor-pointer" : ""
        } ${(isImage || isVideo) && asset.url ? "active:cursor-grabbing" : ""} ${
          selected ? "ring-2 ring-plum" : ""
        }`}
        draggable={(isImage || isVideo) && !!asset.url}
        onDragStart={handleDragStart}
        onClick={() => { if ((isImage || isVideo) && asset.url) setShowPreview(true); }}
      >
        <div className="absolute inset-0 rounded-lg overflow-hidden">
          {isImage && asset.url ? (
            <img
              ref={measureImage}
              src={asset.thumbUrl || asset.url}
              alt={asset.name}
              loading="lazy"
              decoding="async"
              className="w-full h-full object-cover opacity-0 transition-opacity duration-200"
              onLoad={(e) => {
                e.target.classList.replace("opacity-0", "opacity-100");
                measureImage(e.currentTarget);
              }}
              onError={(e) => {
                if (asset.url && e.currentTarget.src !== asset.url) e.currentTarget.src = asset.url;
              }}
            />
          ) : isImage ? (
            <PhotoIcon className="w-10 h-10 text-slate absolute inset-0 m-auto" />
          ) : isVideo && asset.url ? (
            <>
              <video
                ref={measureVideo}
                src={`${asset.url}#t=0.1`}
                muted
                playsInline
                preload="metadata"
                onLoadedMetadata={(e) => measureVideo(e.currentTarget)}
                className="w-full h-full object-cover"
              />
              <span className="absolute inset-0 m-auto flex items-center justify-center w-7 h-7 rounded-full bg-coal/60">
                <PlayIcon className="w-4 h-4 text-cream" />
              </span>
            </>
          ) : isVideo ? (
            <PlayIcon className="w-10 h-10 text-slate absolute inset-0 m-auto" />
          ) : (
            <DocumentIcon className="w-10 h-10 text-slate absolute inset-0 m-auto" />
          )}
        </div>

        {/* Top-left: selection checkbox. */}
        <button
          type="button"
          onClick={handleToggleSelect}
          aria-label={selected ? "Deselect" : "Select"}
          aria-pressed={selected}
          className={`absolute top-1 left-1 z-10 w-4 h-4 rounded flex items-center justify-center border shadow-sm transition-colors ${
            selected
              ? "bg-plum border-plum hover:border-plum/70 text-on-plum opacity-100"
              : "bg-raised/90 border-slate/30 hover:border-plum text-transparent opacity-0 group-hover:opacity-100"
          }`}
        >
          <CheckIcon className="w-3 h-3" strokeWidth={3} />
        </button>

        {/* Top-right: category tag. */}
        {/*
          ⚠️ z-20, NOT z-10, and the inner menu's own z-50 cannot substitute for it.
          This wrapper opens a stacking context, so the dropdown inside it is
          confined to the wrapper's level however high its own z-index goes. At
          z-10 it tied with the edit button below, which is a LATER sibling at the
          same level and therefore painted on top — the pencil punched a hole
          through the open menu, over the "General" row.
        */}
        <div className="absolute top-1 right-1 flex items-center gap-0.5 z-20">
          <div ref={menuRef} className="relative">
            {/* ⚠️ `raised`, NOT `bg-white/90`. White does not flip, so this chip
                and the pencil below it were a light-mode control that survived
                into dark mode — a white tab on a dark tile with slate text on
                it. `raised` is the floating surface in either theme. */}
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); setShowCategoryMenu(!showCategoryMenu); }}
              className="flex items-center gap-0.5 px-1.5 py-0.5 text-[8px] font-medium uppercase bg-raised/90 hover:bg-raised text-slate rounded shadow-sm backdrop-blur-sm transition-colors"
            >
              {currentCategory}
              <ChevronDownIcon className="w-2.5 h-2.5" />
            </button>
            {showCategoryMenu && (
              <div className="absolute top-full right-0 mt-0.5 bg-paper border border-slate/20 rounded shadow-lg overflow-hidden z-50 min-w-[80px]">
                {CARD_CATEGORIES.map((opt) => (
                  <MenuItem
                    key={opt.value}
                    size="sm"
                    selected={currentCategory === opt.value}
                    onClick={(e) => { e.stopPropagation(); handleCategoryChange(opt.value); }}
                  >
                    {opt.label}
                  </MenuItem>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Bottom-right: edit in Canvas (images only). */}
        {isImage && asset.url && (
          <IconButton
            icon={PencilSquareIcon}
            label="Edit in Canvas"
            variant="surface"
            size="xs"
            onClick={handleEdit}
            className="absolute bottom-1 right-1 z-10 opacity-0 hover:bg-plum hover:text-on-plum group-hover:opacity-100"
          />
        )}
      </div>
      <div className="mt-1.5 min-h-[10px] px-0.5 space-y-0">
        {/* Name row */}
        <div className="min-h-[16px]">
          {isEditing ? (
            <input
              ref={inputRef}
              type="text"
              value={editValue}
              onChange={(e) => setEditValue(e.target.value)}
              onKeyDown={handleNameKeyDown}
              onBlur={handleNameSave}
              className="w-full min-w-0 text-[10px] text-ink bg-silver/30 border border-slate/30 rounded px-1 py-0.5 text-left focus:outline-none focus:ring-1 focus:ring-plum focus:border-plum"
            />
          ) : (
            <div
              onClick={handleNameClick}
              className="group/name relative w-full min-w-0 overflow-hidden"
            >
              <p className="text-[10px] text-ink truncate text-left transition-opacity group-hover/name:opacity-0">
                {asset.name}
              </p>
              <p className="absolute inset-0 flex items-center min-w-0 text-[10px] opacity-0 transition-opacity group-hover/name:opacity-100">
                <span className="text-plum font-normal truncate block text-left w-full">
                  {asset.name}
                </span>
              </p>
            </div>
          )}
        </div>
      </div>

      <Modal
        isOpen={showPreview}
        onClose={() => { setShowPreview(false); setDims(null); }}
        title={asset.name}
        showCloseButton
        darkBackdrop
        maxWidth="max-w-3xl"
        heightClass={PREVIEW_MODAL_HEIGHT}
        /* Footer: details + prompt scroll on their own at a FIXED height, so a
           long prompt never shrinks the image above; Edit image stays put. */
        footer={
          <div className="flex items-start justify-between gap-6">
            <div className={`flex-1 min-w-0 ${PREVIEW_FOOTER_HEIGHT} overflow-y-auto pr-1`}>
              <dl className="grid grid-cols-3 gap-x-6 gap-y-3">
                <DetailItem label="Resolution" value={dims ? `${dims.w} × ${dims.h} px` : null} />
                <DetailItem label="Aspect" value={dims ? aspectLabel(dims.w, dims.h) : null} />
                <DetailItem label="Type" value={fileTypeLabel(asset.name, asset.mimeType)} />
                <DetailItem label="Size" value={asset.size} />
                <DetailItem label="Category" value={currentCategory ? currentCategory[0].toUpperCase() + currentCategory.slice(1) : null} />
                <DetailItem label="Added" value={asset.date} />
              </dl>
              {/* Renders nothing for uploads and for anything generated before we
                  started recording prompts. */}
              <PromptDetail prompt={asset.generationPrompt} className="mt-3" />
            </div>

            {isImage && asset.url && (
              <Button variant="primary" size="sm" onClick={handleEdit} className="shrink-0">
                <PencilSquareIcon className="w-4 h-4 mr-1.5" />
                Edit image
              </Button>
            )}
          </div>
        }
      >
        <div className="h-full flex items-center justify-center">
          {isVideo ? (
            <video
              src={asset.url}
              controls
              autoPlay
              playsInline
              onLoadedMetadata={(e) => setDims({ w: e.target.videoWidth, h: e.target.videoHeight })}
              className="max-h-full max-w-full rounded-lg bg-coal"
            />
          ) : (
            <img
              src={asset.url}
              alt={asset.name}
              onLoad={(e) => setDims({ w: e.target.naturalWidth, h: e.target.naturalHeight })}
              className="max-h-full max-w-full object-contain rounded-lg"
            />
          )}
        </div>
      </Modal>
    </div>
  );
}
