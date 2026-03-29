"use client";

export default function BrandKitPicker({ brandKits, selectedId, onSelect }) {
  return (
    <div className="text-left">
      <h3 className="text-sm font-medium text-ink mb-3">
        {brandKits.length > 1 ? "Choose a brand kit" : "Brand Kit"}
      </h3>
      <div className="space-y-2">
        {brandKits.map((kit) => {
          const isSelected = selectedId === kit.id;
          return (
            <button
              key={kit.id}
              onClick={() => onSelect(isSelected ? null : kit.id)}
              className={`w-full flex items-center gap-3 p-3 rounded-lg border-2 transition-all text-left ${
                isSelected ? "border-plum bg-plum/5" : "border-slate/20 hover:border-slate/40"
              }`}
            >
              <div className={`w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 ${
                isSelected ? "border-plum" : "border-slate/40"
              }`}>
                {isSelected && <div className="w-2 h-2 rounded-full bg-plum" />}
              </div>
              <div className="flex-1 min-w-0">
                <span className="text-sm font-medium text-ink block truncate">{kit.name}</span>
                <div className="flex items-center gap-2 mt-1">
                  {kit.colors?.primary?.[0]?.hex && (
                    <div className="flex gap-1">
                      {[kit.colors.primary[0], kit.colors.secondary?.[0]].filter(Boolean).map((c, i) => (
                        <div key={i} className="w-4 h-4 rounded-full border border-slate/20" style={{ backgroundColor: c.hex }} />
                      ))}
                    </div>
                  )}
                  {kit.fonts?.length > 0 && (
                    <span className="text-xs text-slate truncate">{kit.fonts.join(", ")}</span>
                  )}
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
