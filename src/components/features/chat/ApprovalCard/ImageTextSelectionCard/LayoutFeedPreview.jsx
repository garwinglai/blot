"use client";

import { getTemplateById } from "@/lib/layout/resolveTemplate";

const IMG_PATTERN =
  "repeating-linear-gradient(-45deg, transparent, transparent 2px, rgba(0,0,0,0.06) 2px, rgba(0,0,0,0.06) 4px)";

/**
 * Live preview: adWireframes layout slots + hook/headline text.
 * Updates as user changes layoutId, hookOnImage, headlineOnImage.
 */
export default function LayoutFeedPreview({ layoutId, hookOnImage, headlineOnImage }) {
  const template = getTemplateById(layoutId);
  const slots = template?.slots ?? [];
  const aspectRatio = template?.aspectRatio ?? "4:5";

  const imageSlot = slots.find((s) => s.type === "image");
  const headlineSlot =
    slots.find((s) => s.type === "overlay") ??
    slots.find((s) => s.type === "pane") ??
    slots.find((s) => s.type === "text" && s.styleRole === "headline");
  const subheadSlot = slots.find((s) => s.type === "text" && s.styleRole === "subhead");

  const aspectMap = {
    "1:1": "1",
    "4:5": "4/5",
    "9:16": "9/16",
    "16:9": "16/9",
  };
  const aspectStyle = aspectMap[aspectRatio] || "4/5";

  const toStyle = (rect) =>
    rect
      ? {
          left: `${(rect.x ?? 0) * 100}%`,
          top: `${(rect.y ?? 0) * 100}%`,
          width: `${(rect.w ?? 0) * 100}%`,
          height: `${(rect.h ?? 0) * 100}%`,
        }
      : null;

  return (
    <div className="shrink-0 w-[160px]">
      <p className="font-medium text-slate/70 uppercase tracking-wide mb-1.5 text-[10px]">
        Layout preview
      </p>
      <div
        className="relative rounded border border-slate/25 overflow-hidden bg-slate/5"
        style={{ aspectRatio: aspectStyle }}
      >
        {imageSlot?.rect && (
          <div
            className="absolute border border-dashed border-slate/30 flex items-center justify-center"
            style={{
              ...toStyle(imageSlot.rect),
              backgroundImage: IMG_PATTERN,
            }}
            aria-hidden
          >
            <span className="text-[8px] text-slate/50">Product</span>
          </div>
        )}
        {headlineSlot?.rect && hookOnImage && (
          <div
            className="absolute font-bold text-ink text-[10px] leading-tight flex items-center overflow-hidden p-0.5"
            style={{
              ...toStyle(headlineSlot.rect),
              textAlign: headlineSlot.align || "center",
              textShadow: "0 0 2px rgba(255,255,255,0.9)",
            }}
          >
            {hookOnImage}
          </div>
        )}
        {subheadSlot?.rect && headlineOnImage && (
          <div
            className="absolute text-slate/90 text-[9px] leading-tight flex items-center overflow-hidden p-0.5"
            style={{
              ...toStyle(subheadSlot.rect),
              textAlign: subheadSlot.align || "center",
              textShadow: "0 0 2px rgba(255,255,255,0.9)",
            }}
          >
            {headlineOnImage}
          </div>
        )}
        {!template && (
          <div className="absolute inset-0 flex items-center justify-center text-[10px] text-slate/50">
            Select layout
          </div>
        )}
      </div>
    </div>
  );
}
