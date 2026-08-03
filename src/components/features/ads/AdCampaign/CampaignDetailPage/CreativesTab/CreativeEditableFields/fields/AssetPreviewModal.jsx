"use client";

import { useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { PromptDetail } from "@/components/ui";
import { PREVIEW_MODAL_HEIGHT, PREVIEW_FOOTER_HEIGHT } from "@/constants/imagePreview";

/**
 * Enlarged look at one creative image (or video), with the facts underneath and
 * the prompt it was generated from. Shared by the single-image asset field and
 * the carousel card rows so "enlarge" means the same thing everywhere.
 *
 * `preview` is { url, label, asset } or null; null keeps the modal closed.
 */
export default function AssetPreviewModal({ preview, onClose, title }) {
  // Measured off the rendered <img> — the assets table stores no pixel dims.
  const [dims, setDims] = useState(null);
  const isVideo = (preview?.asset?.mime_type || "").startsWith("video/");

  const close = () => {
    setDims(null);
    onClose?.();
  };

  return (
    <Modal
      isOpen={Boolean(preview)}
      onClose={close}
      maxWidth="max-w-2xl"
      showCloseButton
      title={title || preview?.label || "Preview"}
      heightClass={PREVIEW_MODAL_HEIGHT}
      footer={
        preview && (
          // Fixed height, not max-height: the media pane above keeps the same
          // size whether the prompt is one line or twenty.
          <div className={`${PREVIEW_FOOTER_HEIGHT} overflow-y-auto pr-1`}>
            <dl className="grid grid-cols-3 gap-x-6 gap-y-3">
              <Detail label="Resolution" value={dims ? `${dims.w} × ${dims.h} px` : null} />
              <Detail label="Aspect" value={preview.label} />
              <Detail label="Name" value={preview.asset?.file_name} />
            </dl>
            <PromptDetail prompt={preview.asset?.generation_prompt} className="mt-3" />
          </div>
        )
      }
    >
      {preview && (
        <div className="h-full flex items-center justify-center">
          {isVideo ? (
            <video
              src={preview.url}
              controls
              autoPlay
              playsInline
              className="max-h-full max-w-full rounded-md"
            />
          ) : (
            <img
              src={preview.url}
              alt=""
              onLoad={(e) => setDims({ w: e.target.naturalWidth, h: e.target.naturalHeight })}
              className="max-h-full max-w-full rounded-md object-contain"
            />
          )}
        </div>
      )}
    </Modal>
  );
}

// Stacked label/value cell. Hidden without a value, so an unmeasured image or an
// unlabelled variant just leaves a gap rather than printing an em dash.
function Detail({ label, value }) {
  if (!value) return null;
  return (
    <div className="min-w-0">
      <dt className="text-[10px] uppercase tracking-wide text-slate/50">{label}</dt>
      <dd className="text-xs text-ink truncate">{value}</dd>
    </div>
  );
}
