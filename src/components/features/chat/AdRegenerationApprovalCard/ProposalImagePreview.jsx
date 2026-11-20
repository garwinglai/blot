"use client";

import { useState } from "react";
import { ArrowsPointingOutIcon, PencilSquareIcon } from "@heroicons/react/24/outline";
import { useAssets } from "@/hooks/brand";
import CompareColumns from "./CompareColumns";
import AssetViewerModal from "@/components/features/ads/AdCampaign/CampaignDetailPage/CreativesTab/CreativeEditableFields/fields/AssetViewerModal";

/**
 * Current-vs-new preview for the media row of a redraft proposal. Both sides are the SAME size
 * so the pair reads as a balanced comparison; Current is dimmed by CompareColumns. A carousel's
 * cards tile two across inside each side.
 *
 * Both sides carry the editor's usual affordances on the proposal: click to
 * enlarge, Edit to open the canvas. Enlarging opens the draft editor's own
 * AssetViewerModal, so a picture looks the same large wherever it is opened. The canvas edit saves to the library and
 * swaps the result into this card WITHOUT touching the ad — the approval is
 * still the only thing that writes.
 */
export default function ProposalImagePreview({ change, onEditCard, disabled = false }) {
  const [enlarged, setEnlarged] = useState(null); // { url, origin } | null
  const { rawAssets } = useAssets();
  const isVideo = change.media_type === "video";
  const now = (change.current_urls || []).filter(Boolean);
  const next = (change.proposed_urls || []).filter(Boolean);

  const tiles = (urls, editable) => (
    <div className={urls.length > 1 ? "grid grid-cols-2 gap-1.5" : ""}>
      {urls.map((url, i) => (
        <Frame
          key={url}
          url={url}
          isVideo={isVideo}
          onEnlarge={(origin) => setEnlarged({ url, origin })}
          // Video frames aren't canvas-editable, same rule as the ad editor.
          onEdit={editable && !isVideo && onEditCard ? () => onEditCard(i) : null}
          disabled={disabled}
        />
      ))}
    </div>
  );

  return (
    <div>
      <CompareColumns showCurrent={now.length > 0} current={tiles(now, false)} next={tiles(next, true)} />

      <AssetViewerModal viewing={enlarged ? toViewing(enlarged, isVideo, rawAssets) : null} onClose={() => setEnlarged(null)} />
    </div>
  );
}

/**
 * The viewer's { url, label, asset } for a proposal url. The library row, when the picture has one,
 * fills the viewer's name and prompt. Otherwise a bare stand-in that still says image or video.
 */
function toViewing({ url, origin }, isVideo, rawAssets) {
  const asset = (rawAssets || []).find((a) => a.url === url);
  return { url, origin, label: null, asset: asset || { url, mime_type: isVideo ? "video/mp4" : "image/png" } };
}

/**
 * One preview frame. Buttons, not a wrapping label — this whole row sits inside
 * the change row's `<label>`, and a click on a nested control would otherwise
 * toggle that row's checkbox on its way up.
 */
function Frame({ url, isVideo, onEnlarge, onEdit, disabled }) {
  // The clicked element rides along, so the viewer can zoom out of it and back into it.
  const stop = (fn) => (e) => {
    e.preventDefault();
    e.stopPropagation();
    fn?.(e.currentTarget);
  };
  return (
    <div
      // The frame takes the ad's own shape: a 4:5 or 9:16 ad shown in a square was
      // cut off, and the owner judged a picture they could not fully see.
      className="group relative w-full max-w-[280px] overflow-hidden rounded-md border border-hairline bg-paper"
    >
      <button
        type="button"
        onClick={stop(onEnlarge)}
        aria-label="Enlarge"
        className="block w-full cursor-zoom-in focus:outline-none focus:ring-2 focus:ring-plum/30"
      >
        {isVideo ? (
          <video src={`${url}#t=0.1`} muted playsInline preload="metadata" className="block w-full h-auto" />
        ) : (
          <img src={url} alt="" className="block w-full h-auto" />
        )}
        <div className="absolute inset-0 bg-coal/0 group-hover:bg-coal/20 transition-colors flex items-center justify-center pointer-events-none">
          <ArrowsPointingOutIcon className="w-5 h-5 text-white opacity-0 group-hover:opacity-100 transition-opacity" />
        </div>
      </button>
      {onEdit && (
        <button
          type="button"
          onClick={stop(onEdit)}
          disabled={disabled}
          aria-label="Edit image"
          className="absolute bottom-1.5 right-1.5 inline-flex items-center gap-1 rounded-md bg-coal/70 px-2 py-1 text-[11px] font-medium text-white backdrop-blur-sm hover:bg-coal/85 transition-colors focus:outline-none focus:ring-2 focus:ring-white/50 disabled:opacity-50"
        >
          <PencilSquareIcon className="w-3.5 h-3.5" />
          Edit
        </button>
      )}
    </div>
  );
}
