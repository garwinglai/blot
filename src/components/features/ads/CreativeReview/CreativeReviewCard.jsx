"use client";

import { useState } from "react";

export default function CreativeReviewCard({ creative, isSelected, onToggle, onEdit }) {
  const [imgError, setImgError] = useState(false);

  return (
    <div className={`rounded-lg border overflow-hidden transition-all ${isSelected ? "ring-2 ring-emerald-500/50 border-emerald-500/30" : "border-slate/20 hover:border-slate/40"}`}>
      <div className="aspect-[4/5] relative bg-slate/5">
        {creative.imageUrl && !imgError ? (
          <img
            src={creative.imageUrl}
            alt={creative.angle || "Ad creative"}
            className="w-full h-full object-cover"
            onError={() => setImgError(true)}
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-sm text-slate/40">
            No preview
          </div>
        )}
        {creative.angle && (
          <span className="absolute top-2 left-2 bg-ink/70 text-white text-[10px] font-medium px-2 py-0.5 rounded">
            {creative.angle}
          </span>
        )}
      </div>
      <div className="p-3 flex items-center gap-2">
        <button
          onClick={() => onToggle?.(creative.id)}
          className={`flex-1 text-xs font-medium py-1.5 rounded-md transition-colors ${isSelected ? "bg-emerald-500 text-white" : "bg-slate/10 text-ink hover:bg-emerald-500/10 hover:text-emerald-700"}`}
        >
          {isSelected ? "✓ Used" : "✓ Use"}
        </button>
        <button
          onClick={() => onEdit?.(creative)}
          className="flex-1 text-xs font-medium py-1.5 rounded-md bg-slate/10 text-ink hover:bg-plum/10 hover:text-plum transition-colors"
        >
          ✏ Edit
        </button>
        <button
          onClick={() => onToggle?.(creative.id)}
          className={`flex-1 text-xs font-medium py-1.5 rounded-md transition-colors ${!isSelected ? "bg-slate/10 text-slate/60" : "bg-slate/10 text-ink hover:bg-slate/20"}`}
          disabled={!isSelected}
        >
          ✗ Skip
        </button>
      </div>
    </div>
  );
}
