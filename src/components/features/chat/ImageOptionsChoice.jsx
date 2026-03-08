"use client";

import { PhotoIcon, SparklesIcon, XMarkIcon } from "@heroicons/react/24/outline";

const OPTIONS = [
  {
    id: "upload",
    title: "Upload my images",
    description: "Drag or upload your own product images",
    icon: PhotoIcon,
    sendValue: "I'll upload my own images",
  },
  {
    id: "generate",
    title: "Generate for me",
    description: "Blot creates images using your plan's creative direction",
    icon: SparklesIcon,
    sendValue: "Generate images for me",
  },
  {
    id: "none",
    title: "No images needed",
    description: "Text-only ads — skip image generation",
    icon: XMarkIcon,
    sendValue: "No images needed",
  },
];

export default function ImageOptionsChoice({ onSelect, disabled }) {
  return (
    <div
      className="mt-4 flex flex-col rounded-lg border border-slate/10 overflow-hidden"
      role="group"
      aria-label="How to add images"
    >
      {OPTIONS.map((opt, i) => {
        const Icon = opt.icon;
        return (
          <button
            key={opt.id}
            type="button"
            onClick={() => onSelect?.(opt.sendValue)}
            disabled={disabled}
            className={`
              group w-full flex items-start gap-3 px-4 py-3.5 text-left
              transition-colors duration-150
              ${i > 0 ? "border-t border-slate/10" : ""}
              ${disabled ? "cursor-not-allowed opacity-70" : "hover:bg-slate/5 active:bg-slate/10"}
            `}
          >
            <Icon className="w-5 h-5 text-slate/60 shrink-0 mt-0.5" />
            <div className="flex flex-col gap-0.5 min-w-0 flex-1">
              <span className="text-[15px] font-medium leading-snug text-ink">{opt.title}</span>
              <span className="text-[13px] leading-snug text-slate">{opt.description}</span>
            </div>
          </button>
        );
      })}
    </div>
  );
}
