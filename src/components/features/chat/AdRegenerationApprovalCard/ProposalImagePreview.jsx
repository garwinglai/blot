"use client";

import { useState } from "react";
import { ArrowsPointingOutIcon, PencilSquareIcon } from "@heroicons/react/24/outline";
import { Modal } from "@/components/ui";

// The "now" row is a reference point, not something to judge — it stays small.
// The proposal is the decision, so it gets its own line at 3x, which is the
// smallest size where you can actually tell whether the ad works.
const NOW_SIZE = 56;
const NEW_SIZE = 168;

/**
 * Old-vs-new preview for the media row of a redraft proposal.
 *
 * Both sides carry the editor's usual affordances on the proposal: click to
 * enlarge, Edit to open the canvas. The canvas edit saves to the library and
 * swaps the result into this card WITHOUT touching the ad — the approval is
 * still the only thing that writes.
 */
export default function ProposalImagePreview({ change, onEditCard, disabled = false }) {
  const [enlarged, setEnlarged] = useState(null);
  const isVideo = change.media_type === "video";
  const now = (change.current_urls || []).filter(Boolean);
  const next = (change.proposed_urls || []).filter(Boolean);

  return (
    <div className="space-y-2">
      {now.length > 0 && (
        <div>
          <Caption muted>Now</Caption>
          <div className="flex items-center gap-1">
            {now.map((url) => (
              <Frame
                key={url}
                url={url}
                size={NOW_SIZE}
                isVideo={isVideo}
                muted
                onEnlarge={() => setEnlarged(url)}
              />
            ))}
          </div>
        </div>
      )}

      <div>
        <Caption>New</Caption>
        <div className="flex flex-wrap items-start gap-2">
          {next.map((url, i) => (
            <Frame
              key={url}
              url={url}
              size={NEW_SIZE}
              isVideo={isVideo}
              onEnlarge={() => setEnlarged(url)}
              // Video frames aren't canvas-editable, same rule as the ad editor.
              onEdit={!isVideo && onEditCard ? () => onEditCard(i) : null}
              disabled={disabled}
            />
          ))}
        </div>
      </div>

      <Modal
        isOpen={Boolean(enlarged)}
        onClose={() => setEnlarged(null)}
        title={change.label || "Ad image"}
        showCloseButton
        maxWidth="max-w-2xl"
      >
        {enlarged && (
          isVideo
            ? <video src={enlarged} controls playsInline className="w-full rounded-md" />
            : <img src={enlarged} alt="" className="w-full rounded-md" />
        )}
      </Modal>
    </div>
  );
}

function Caption({ children, muted }) {
  return (
    <p className={`text-[10px] uppercase tracking-wide mb-1 ${muted ? "text-slate/40" : "text-slate/70 font-semibold"}`}>
      {children}
    </p>
  );
}

/**
 * One preview frame. Buttons, not a wrapping label — this whole row sits inside
 * the change row's `<label>`, and a click on a nested control would otherwise
 * toggle that row's checkbox on its way up.
 */
function Frame({ url, size, isVideo, muted, onEnlarge, onEdit, disabled }) {
  const stop = (fn) => (e) => {
    e.preventDefault();
    e.stopPropagation();
    fn?.();
  };
  return (
    <div
      className={`group relative rounded-md overflow-hidden border border-slate/20 bg-paper ${muted ? "opacity-60" : ""}`}
      style={{ width: size, height: size }}
    >
      <button
        type="button"
        onClick={stop(onEnlarge)}
        aria-label="Enlarge"
        className="block w-full h-full cursor-zoom-in focus:outline-none focus:ring-2 focus:ring-plum/30"
      >
        {isVideo ? (
          <video src={`${url}#t=0.1`} muted playsInline preload="metadata" className="w-full h-full object-cover" />
        ) : (
          <img src={url} alt="" className="w-full h-full object-cover" />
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
