"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { PhotoIcon, ArrowsPointingOutIcon, PencilSquareIcon } from "@heroicons/react/24/outline";
import { PlayIcon } from "@heroicons/react/24/solid";
import { useAssets } from "@/hooks/brand";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { CREATIVE_ASPECTS, aspectToCss } from "@/lib/ads/creative/aspectRatio";
import { useFieldSaver } from "../useFieldSaver";
import { useRegenPulse } from "../useRegenPulse";
import { useResolveAssetIds } from "@/hooks/brand/useResolveAssetIds";
import FieldShell from "./FieldShell";
import AssetPickerModal from "./AssetPickerModal";
import ThumbImage from "./ThumbImage";
import MediaSkeleton from "../../MediaSkeleton";
import PreviewButton from "./PreviewButton";
import AssetViewerModal from "./AssetViewerModal";
import { useAdFormSource, useFieldLock } from "../adFormSource";
import { AD_FIELDS } from "@/lib/ads/meta/liveEditability";

// Width of the primary (editable) creative image. Half the field's width
// (container query units, see the @container wrapper below), so it grows and
// shrinks with the panel, held between a readable floor and a sane ceiling.
const PRIMARY_SIZE = "clamp(240px, 50cqw, 440px)";

/**
 * Attaches an asset (image/video) to a creative. row_key="asset" stores the
 * PRIMARY (1:1) asset UUID on the cohort draft row; the box also carries an
 * `asset_variants` map ({ "1:1", "4:5", "9:16" }) generated together on "Use
 * this creative".
 *
 * Layout: the "Asset" label and the add/change button sit on one header row.
 * Below, the primary image shows large with an "Edit" button (bottom-right) that
 * opens the canvas editor; any extra aspect variants show as small thumbnails
 * beside it. Legacy boxes (no variants) show the single asset large.
 */
export default function AssetField({ planId, adIndex, creative, needed = false, onSaved, onPreviewChange, onOpenPreview = null }) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [viewing, setViewing] = useState(null); // { url, label, asset, origin } | null
  const { rawAssets } = useAssets();
  const { openCanvasModal } = useWorkspace();
  const lock = useFieldLock(AD_FIELDS.ASSET);
  const { onReplaceAsset } = useAdFormSource();

  const { value, onChange, saving, error } = useFieldSaver({
    planId, adIndex, rowKey: "asset",
    currentValue: creative.asset_id || null,
    onSaved,
    onLocalChange: (v) => onPreviewChange?.("asset_id", v || null),
  });

  // An approved image regeneration is landing. Hold the skeleton until the new
  // asset_id arrives, so the old image doesn't sit there looking like nothing
  // happened while the write and the assets refetch complete.
  const { isPending: swapping } = useRegenPulse(adIndex, "asset", value);

  const assetById = useMemo(() => {
    const m = {};
    for (const a of rawAssets || []) m[a.id] = a;
    return m;
  }, [rawAssets]);

  const handleSelect = (assetId) => {
    onChange(assetId);
    setPickerOpen(false);
  };

  // Open the canvas editor on this ad's image. On "Update creative" the canvas
  // saves a NEW asset and rebinds the ad (see /edit-image); the old asset stays.
  const handleEdit = (thumb) => {
    if (!thumb?.asset?.url) return;
    openCanvasModal({
      imageUrl: thumb.asset.url,
      assetId: thumb.asset.id,
      adEdit: { planId, adIndex },
    });
  };

  // Variants are valid only while the 1:1 still matches the box's asset_id. A
  // manual asset swap (via the picker) leaves the old variant set stale, so we
  // fall back to showing just the chosen asset until it's regenerated.
  const variants = creative.asset_variants;
  const variantsValid =
    variants && variants["1:1"]?.asset_id && variants["1:1"].asset_id === value;

  // The thumbnails to render. First entry is the primary (editable) image.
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
  } else if (creative.asset_url) {
    // A live ad: Meta hands back the picture's url (a video's thumbnail), not a
    // library row, so it is drawn as an image either way.
    thumbs.push({ label: null, url: creative.asset_url, asset: { url: creative.asset_url, mime_type: "image/jpeg" } });
  }

  const primary = thumbs[0] || null;
  const secondaries = thumbs.slice(1);

  // The ad knows its asset_id from the plan, but the asset ROWS come from a
  // separate, cached fetch. Until a drawable row lands there's an id with nothing
  // behind it, and falling through to the "+ Asset" button below would tell the
  // user this ad has no image when one is seconds away. useResolveAssetIds holds
  // the skeleton, asks the library again, and only gives up after a bounded wait.
  // ⚠️ Not on the refetch's own promise (dogfood 2026-10-30): mutate() can resolve
  // before the new rows land, so "+ Asset" flashed for a few seconds first.
  const { resolving: rowResolving } = useResolveAssetIds(primary ? [] : [value], rawAssets);
  const resolving = rowResolving || swapping;

  return (
    <>
      <FieldShell
        needed={needed}
        label="Asset"
        as="div"
        required
        saving={saving}
        updating={swapping}
        error={error}
        info={lock}
        hint={
          <span className="flex items-center gap-1.5">
            {!lock && <ChangeButton onClick={() => setPickerOpen(true)} hasAsset={Boolean(value)} />}
            <PreviewButton onClick={onOpenPreview} />
          </span>
        }
      >
        <div className="@container">
          {primary && !swapping ? (
            <div className="flex items-start gap-3">
              <PrimaryAsset
                thumb={primary}
                onOpen={(e) => setViewing({ ...primary, origin: e?.currentTarget })}
                onEdit={lock ? null : () => handleEdit(primary)}
              />
              {secondaries.length > 0 && (
                <div className="flex items-end gap-2.5 pt-1">
                  {secondaries.map((t) => (
                    <VariantThumb key={t.label || "asset"} thumb={t} onOpen={(e) => setViewing({ ...t, origin: e?.currentTarget })} />
                  ))}
                </div>
              )}
            </div>
          ) : resolving ? (
            <div
              className="rounded-lg border border-slate/25 overflow-hidden bg-paper"
              style={{ width: PRIMARY_SIZE }}
            >
              <MediaSkeleton aspectRatio="1 / 1" />
            </div>
          ) : lock ? (
            <div
              className="flex items-center justify-center rounded-md border border-dashed border-slate/30 bg-paper text-[11px] text-slate"
              style={{ width: PRIMARY_SIZE, aspectRatio: "1 / 1" }}
            >
              No image on this ad
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setPickerOpen(true)}
              className="w-full aspect-[4/3] max-w-[180px] rounded-md border border-dashed border-slate/30 bg-paper hover:border-plum/40 flex flex-col items-center justify-center gap-1 text-slate hover:text-plum transition-colors"
            >
              <PhotoIcon className="w-6 h-6" />
              <span className="text-[11px] font-medium">+ Asset</span>
            </button>
          )}
        </div>
        {/* A live ad's picture is swapped by Blot making a new one with the owner,
            so the way to change it is a conversation, not the picker. */}
        {lock && onReplaceAsset && (
          <button
            type="button"
            onClick={onReplaceAsset}
            className="mt-2 text-[12px] text-plum underline underline-offset-2 hover:text-plum/80"
          >
            Build a replacement with Blot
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

      <AssetViewerModal viewing={viewing} onClose={() => setViewing(null)} />
    </>
  );
}

/**
 * The primary (editable) creative image, shown large. Click to open the image
 * full screen (AssetViewerModal); the "Edit" button (bottom-right) opens the canvas editor. Videos show
 * a placeholder and no Edit button (the canvas edits images only).
 *
 * ⚠️ NO HOVER HINT ON A LOCKED FORM. A disabled fieldset (a launched ad, or one
 * opened while the rest of the batch builds) disables this button, but `:hover`
 * still fired on the wrapper, so the hint promised a click that did nothing. The
 * hover group is the button itself, and a disabled button takes no pointer.
 */
function PrimaryAsset({ thumb, onOpen, onEdit }) {
  const isImage = thumb.asset?.url && !(thumb.asset?.mime_type || "").startsWith("video/");
  // Known ratio (a labelled variant) → frame to that ratio. A single asset with
  // no label → render at the image's NATURAL aspect instead of forcing a square,
  // so a 4:5 shows as 4:5 with no crop.
  const known = Boolean(thumb.label);
  // Skeleton until the media paints, so flipping the Format toggle (which
  // remounts this field) never flashes an empty box. While loading, a natural
  // asset reserves a square so the skeleton has a visible area; once loaded it
  // sizes to the image's real aspect.
  const [loaded, setLoaded] = useState(false);
  const mediaRef = useRef(null);
  useEffect(() => {
    setLoaded(false);
    const el = mediaRef.current;
    if (!el) return;
    if (isImage) {
      if (el.complete && el.naturalWidth > 0) setLoaded(true);
    } else if (el.readyState >= 2) {
      setLoaded(true);
    }
  }, [thumb.url, isImage]);
  const mediaFit = known ? "w-full h-full object-cover" : "block w-full h-auto";
  const mediaClass = `${mediaFit} transition-opacity duration-200 ${loaded ? "opacity-100" : "opacity-0"}`;
  return (
    <div className="flex flex-col items-start gap-1">
      <div
        className="relative rounded-lg border border-slate/25 overflow-hidden bg-paper"
        style={
          known
            ? { width: PRIMARY_SIZE, aspectRatio: aspectToCss(thumb.label) }
            : { width: PRIMARY_SIZE, ...(loaded ? {} : { aspectRatio: "1 / 1" }) }
        }
      >
        {!loaded && <div className="absolute inset-0 animate-pulse bg-slate/15 pointer-events-none z-[1]" aria-hidden="true" />}
        <MediaButton
          onClick={onOpen}
          label={`View the image large${thumb.label ? ` at ${thumb.label}` : ""}`}
          className={`block w-full ${known ? "h-full" : ""}`}
        >
          {isImage ? (
            <img ref={mediaRef} src={thumb.url} alt="" onLoad={() => setLoaded(true)} onError={() => setLoaded(true)} className={mediaClass} />
          ) : (
            <video
              ref={mediaRef}
              src={`${thumb.url}#t=0.1`}
              muted
              playsInline
              preload="metadata"
              onLoadedData={() => setLoaded(true)}
              className={mediaClass}
            />
          )}
          {onOpen && <PreviewHint />}
          {/* Video marker — bottom-LEFT so it never collides with Edit. */}
          {!isImage && <VideoBadge />}
        </MediaButton>
        {isImage && onEdit && (
          <button
            type="button"
            onClick={onEdit}
            aria-label="Edit image"
            className="absolute bottom-2 right-2 disabled:hidden inline-flex items-center gap-1 rounded-md bg-coal/70 px-2 py-1 text-[11px] font-medium text-white backdrop-blur-sm hover:bg-coal/85 transition-colors focus:outline-none focus:ring-2 focus:ring-white/50"
          >
            <PencilSquareIcon className="w-3.5 h-3.5" />
            Edit
          </button>
        )}
      </div>
      {thumb.label && (
        <span className="text-[10px] text-slate font-medium leading-none">{thumb.label}</span>
      )}
    </div>
  );
}

/**
 * One secondary aspect thumbnail, sized to its ratio (fixed height, ratio-derived
 * width). Click to open that image full screen. Label sits
 * underneath.
 */
function VariantThumb({ thumb, onOpen }) {
  const isImage = thumb.asset?.url && !(thumb.asset?.mime_type || "").startsWith("video/");
  return (
    <div className="flex flex-col items-center gap-1">
      <MediaButton
        onClick={onOpen}
        label={`View the ${thumb.label || ""} image large`}
        className="relative rounded-md border border-slate/25 overflow-hidden bg-paper"
        style={{ height: 84, aspectRatio: aspectToCss(thumb.label || "1:1") }}
      >
        <ThumbImage src={thumb.url} isVideo={!isImage} />
        {onOpen && <PreviewHint small />}
        {!isImage && <VideoBadge />}
      </MediaButton>
      {thumb.label && (
        <span className="text-[10px] text-slate font-medium leading-none">{thumb.label}</span>
      )}
    </div>
  );
}

/**
 * The picture as a control that opens it full screen, or as a plain frame when
 * there is nothing to open. `group` lives here (see PrimaryAsset), and a disabled
 * button drops the pointer so a locked form shows no hint.
 */
function MediaButton({ onClick, label, className = "", style, children }) {
  if (!onClick) return <div className={className} style={style}>{children}</div>;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title="View large"
      className={`group cursor-zoom-in disabled:pointer-events-none focus:outline-none focus-visible:ring-2 focus-visible:ring-plum/30 ${className}`}
      style={style}
    >
      {children}
    </button>
  );
}

/** What a click does, shown on hover: open the picture large. */
function PreviewHint({ small = false }) {
  return (
    <span className="pointer-events-none absolute inset-0 flex items-center justify-center bg-coal/0 transition-colors group-hover:bg-coal/25 group-focus-visible:bg-coal/25">
      <span className={`inline-flex items-center gap-1 rounded-full bg-coal/70 font-medium text-white opacity-0 backdrop-blur-sm transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 ${small ? "p-1.5" : "px-2.5 py-1 text-[11px]"}`}>
        <ArrowsPointingOutIcon className="h-3.5 w-3.5" aria-hidden="true" />
        {!small && "View large"}
      </span>
    </span>
  );
}

/**
 * Marks a thumbnail as video. Sits bottom-left so it clears the Edit button on
 * the primary asset, and stays visible through the hover overlay.
 */
function VideoBadge() {
  return (
    <span className="absolute bottom-2 left-2 inline-flex items-center justify-center rounded-full bg-coal/70 p-1.5 backdrop-blur-sm pointer-events-none">
      <PlayIcon className="w-3 h-3 text-cream translate-x-px" />
    </span>
  );
}

/** Compact add/change control that lives in the section header, right-aligned. */
function ChangeButton({ onClick, hasAsset }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="rounded-md border border-slate/30 bg-card px-2 py-1 text-[11.5px] font-medium text-ink transition-colors hover:border-slate"
    >
      {hasAsset ? "Change" : "+ Add image"}
    </button>
  );
}
