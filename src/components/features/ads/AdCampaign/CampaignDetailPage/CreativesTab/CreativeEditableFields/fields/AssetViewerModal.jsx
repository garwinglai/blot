"use client";

import { useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { PromptDetail } from "@/components/ui";
import { useZoomTransition } from "./useZoomTransition";

/**
 * Near full-screen look at one creative image (or video). Facts sit in a narrow
 * left column (resolution, aspect, name, the prompt it was made from) and the
 * picture fills the rest, so the user can judge the image itself. Clicking the
 * thumbnail opens this; the Preview button is what shows the ad in placement.
 *
 * `viewing` is { url, label, asset, origin? } or null; null keeps the modal closed. `origin` is
 * the thumbnail that was clicked: given one, the picture zooms out of it and back into it on
 * close (useZoomTransition). Without one the modal just fades.
 */
export default function AssetViewerModal({ viewing, onClose }) {
  // Measured off the rendered <img>. The assets table stores no pixel dims.
  const [dims, setDims] = useState(null);
  const isVideo = (viewing?.asset?.mime_type || "").startsWith("video/");

  const zoom = useZoomTransition(viewing, () => {
    setDims(null);
    onClose?.();
  }, isVideo);

  return (
    <Modal
      isOpen={Boolean(viewing)}
      onClose={zoom.requestClose}
      visible={zoom.visible}
      maxWidth="max-w-[96vw]"
      heightClass="h-[94vh]"
      showCloseButton
      title={isVideo ? "Video" : "Image"}
    >
      {viewing && (
        <div className="h-full flex flex-col md:flex-row gap-6">
          <aside className="md:w-72 shrink-0 md:overflow-y-auto md:pr-2 space-y-4">
            <dl className="space-y-3">
              <Detail label="Resolution" value={dims ? `${dims.w} × ${dims.h} px` : null} />
              <Detail label="Aspect" value={viewing.label} />
              <Detail label="Name" value={viewing.asset?.file_name} />
            </dl>
            <PromptDetail prompt={viewing.asset?.generation_prompt} />
          </aside>
          {/* The media sits in an absolute box inset from the stage, so its size
              comes from the stage and never from the image. object-contain then
              fits the whole picture inside, with a margin on every side. */}
          <div className="relative flex-1 min-h-[50vh] md:min-h-0 min-w-0 rounded-lg bg-paper">
            <div className="absolute inset-6 md:inset-10">
              {isVideo ? (
                <video src={viewing.url} controls autoPlay playsInline className="w-full h-full object-contain" />
              ) : (
                <img
                  ref={zoom.imgRef}
                  src={viewing.url}
                  alt=""
                  onLoad={(e) => setDims({ w: e.target.naturalWidth, h: e.target.naturalHeight })}
                  className={`w-full h-full object-contain ${zoom.showReal ? "" : "invisible"}`}
                />
              )}
            </div>
          </div>
        </div>
      )}
      {zoom.ghostNode}
    </Modal>
  );
}

// Label over value. Hidden without a value, so an unmeasured image or an
// unlabelled asset leaves no empty row.
function Detail({ label, value }) {
  if (!value) return null;
  return (
    <div className="min-w-0">
      <dt className="text-[11px] font-medium uppercase tracking-wide text-slate">{label}</dt>
      <dd className="mt-0.5 text-[13px] text-ink break-words">{value}</dd>
    </div>
  );
}
