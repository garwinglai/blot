"use client";

import BrandKitPicker from "./BrandKitPicker";
import DesignGrid from "./DesignGrid";

export default function CanvaSelectionPanel({
  brandKits, designs, selectedBrandKitId, selectedDesignIds,
  onSelectBrandKit, onToggleDesign, onSelectAllDesigns, onImport, onSkip, importing,
}) {
  const designCount = selectedDesignIds.length;
  const hasSelection = selectedBrandKitId || designCount > 0;
  const isEmpty = brandKits.length === 0 && designs.length === 0;

  if (isEmpty) {
    return (
      <div className="text-center py-6">
        <p className="text-sm text-slate mb-1">No brand kits or designs found in your Canva account.</p>
        <p className="text-xs text-slate/60 mb-6">You can import designs later from Settings.</p>
        <button onClick={onSkip} className="w-full px-4 py-3 bg-plum text-white rounded-lg hover:bg-plum/90 font-medium transition-colors">
          Continue
        </button>
      </div>
    );
  }

  const label = designCount > 0
    ? `Import ${designCount} design${designCount !== 1 ? "s" : ""}${selectedBrandKitId ? " + brand kit" : ""}`
    : selectedBrandKitId ? "Import brand kit" : "Select items to import";

  return (
    <div className="space-y-5">
      {brandKits.length > 0 && (
        <BrandKitPicker brandKits={brandKits} selectedId={selectedBrandKitId} onSelect={onSelectBrandKit} />
      )}
      {designs.length > 0 && (
        <DesignGrid designs={designs} selectedIds={selectedDesignIds} onToggle={onToggleDesign} onSelectAll={onSelectAllDesigns} />
      )}
      <button
        onClick={onImport}
        disabled={!hasSelection || importing}
        className="w-full px-4 py-3 bg-plum text-white rounded-lg hover:bg-plum/90 font-medium disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex items-center justify-center gap-2"
      >
        {importing && <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />}
        {importing ? "Importing..." : label}
      </button>
      <button onClick={onSkip} className="w-full px-4 py-2 text-sm text-slate/60 hover:text-slate transition-colors">
        Skip for now
      </button>
    </div>
  );
}
