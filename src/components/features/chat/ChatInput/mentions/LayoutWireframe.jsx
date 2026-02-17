"use client";

const IMG_PATTERN = "repeating-linear-gradient(-45deg, transparent, transparent 2px, rgba(0,0,0,0.06) 2px, rgba(0,0,0,0.06) 4px)";

/**
 * Wireframe: Hook, Context, Image.
 * Color-coded for quick scanning — plum (Hook), slate (Context), gray+pattern (Image).
 */
export default function LayoutWireframe({ slots = [], aspectRatio = "1:1", className = "" }) {
  const imageSlot = slots.find((s) => s.type === "image");
  const hookSlot =
    slots.find((s) => s.type === "overlay") ??
    slots.find((s) => s.type === "pane") ??
    slots.find((s) => s.type === "text" && s.styleRole === "headline");
  const contextSlot = slots.find((s) => s.type === "text" && s.styleRole === "subhead");

  const aspectMap = {
    "1:1": "aspect-square",
    "4:5": "aspect-[4/5]",
    "9:16": "aspect-[9/16]",
    "16:9": "aspect-video",
  };
  const aspectClass = aspectMap[aspectRatio] || "aspect-square";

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
    <div
      className={`relative w-full overflow-hidden bg-paper/80 border border-slate/25 ${aspectClass} ${className}`}
      style={{ minHeight: 0 }}
    >
      {hookSlot?.rect && (
        <div
          className="absolute border border-plum/30 bg-plum/15 flex items-center justify-center"
          style={toStyle(hookSlot.rect)}
        >
          <span className="text-[8px] font-medium text-plum/90">Hook</span>
        </div>
      )}
      {contextSlot?.rect && (
        <div
          className="absolute border border-slate/35 bg-slate/15 flex items-center justify-center"
          style={toStyle(contextSlot.rect)}
        >
          <span className="text-[8px] font-medium text-slate/80">Context</span>
        </div>
      )}
      {imageSlot?.rect && (
        <div
          className="absolute border border-silver/60 bg-silver/50"
          style={{
            ...toStyle(imageSlot.rect),
            backgroundImage: IMG_PATTERN,
          }}
        />
      )}
    </div>
  );
}
