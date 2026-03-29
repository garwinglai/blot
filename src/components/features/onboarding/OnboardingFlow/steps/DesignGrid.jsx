"use client";

import Image from "next/image";

export default function DesignGrid({ designs, selectedIds, onToggle, onSelectAll, maxSelections = 10 }) {
  const atMax = selectedIds.length >= maxSelections;
  const allSelected = selectedIds.length === Math.min(designs.length, maxSelections) && designs.length > 0;

  const handleSelectAll = () => {
    if (onSelectAll) {
      onSelectAll();
    } else {
      // Fallback: toggle each design
      if (allSelected) {
        selectedIds.forEach((id) => onToggle(id));
      } else {
        designs.slice(0, maxSelections).forEach((d) => {
          if (!selectedIds.includes(d.id)) onToggle(d.id);
        });
      }
    }
  };

  return (
    <div className="text-left">
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-sm font-medium text-ink">Recent Designs</h3>
        <div className="flex items-center gap-3">
          {selectedIds.length > 0 && (
            <span className="text-xs text-plum font-medium">{selectedIds.length}/{maxSelections}</span>
          )}
          {designs.length > 0 && (
            <button onClick={handleSelectAll} className="text-xs text-plum hover:text-plum/80 font-medium transition-colors">
              {allSelected ? "Deselect all" : "Select all"}
            </button>
          )}
        </div>
      </div>
      <div className="grid grid-cols-3 gap-2 max-h-72 overflow-y-auto pr-1">
        {designs.map((design) => {
          const isSelected = selectedIds.includes(design.id);
          const isDisabled = atMax && !isSelected;
          return (
            <button
              key={design.id}
              onClick={() => !isDisabled && onToggle(design.id)}
              disabled={isDisabled}
              className={`relative rounded-lg border-2 overflow-hidden transition-all aspect-[4/3] ${
                isSelected
                  ? "border-plum ring-1 ring-plum/30"
                  : isDisabled
                    ? "border-slate/10 opacity-40 cursor-not-allowed"
                    : "border-slate/20 hover:border-slate/40"
              }`}
            >
              {design.thumbnailUrl ? (
                <Image src={design.thumbnailUrl} alt={design.title} fill className="object-cover" sizes="120px" unoptimized />
              ) : (
                <div className="w-full h-full bg-silver/20 flex items-center justify-center">
                  <span className="text-xs text-slate/40">No preview</span>
                </div>
              )}
              <div className={`absolute top-1.5 right-1.5 w-5 h-5 rounded border-2 flex items-center justify-center ${
                isSelected ? "bg-plum border-plum" : "bg-white/80 border-slate/40"
              }`}>
                {isSelected && (
                  <svg className="w-3 h-3 text-white" fill="currentColor" viewBox="0 0 20 20">
                    <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                  </svg>
                )}
              </div>
              <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/60 to-transparent px-1.5 pb-1 pt-4">
                <span className="text-[10px] text-white truncate block">{design.title}</span>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
