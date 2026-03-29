"use client";

import { useState } from "react";

export default function CanvaConflictContent({ conflict, onResolve, onResolved }) {
  const [colorSource, setColorSource] = useState("existing");
  const [fontSource, setFontSource] = useState("existing");

  const hasColorConflict = hasColors(conflict.canva.colors) && hasColors(conflict.existing.colors);
  const hasFontConflict = conflict.canva.fonts?.length > 0 && conflict.existing.fonts?.length > 0;

  const handleApply = async () => {
    await onResolve({
      useCanvaColors: colorSource === "canva",
      useCanvaFonts: fontSource === "canva",
    });
    onResolved();
  };

  return (
    <div className="space-y-5">
      <p className="text-sm text-slate">We found brand data that differs from your current brand kit. Pick which to keep.</p>

      {hasColorConflict && (
        <ConflictRow label="Colors" selected={colorSource} onSelect={setColorSource}>
          <SourceOption label="Keep current" selected={colorSource === "existing"} onSelect={() => setColorSource("existing")}>
            <ColorPreview colors={conflict.existing.colors} />
          </SourceOption>
          <SourceOption label="Use Canva" selected={colorSource === "canva"} onSelect={() => setColorSource("canva")}>
            <ColorPreview colors={conflict.canva.colors} />
          </SourceOption>
        </ConflictRow>
      )}

      {hasFontConflict && (
        <ConflictRow label="Fonts" selected={fontSource} onSelect={setFontSource}>
          <SourceOption label="Keep current" selected={fontSource === "existing"} onSelect={() => setFontSource("existing")}>
            <FontPreview fonts={conflict.existing.fonts} />
          </SourceOption>
          <SourceOption label="Use Canva" selected={fontSource === "canva"} onSelect={() => setFontSource("canva")}>
            <FontPreview fonts={conflict.canva.fonts} />
          </SourceOption>
        </ConflictRow>
      )}

      <button onClick={handleApply} className="w-full px-4 py-3 bg-plum text-white rounded-lg hover:bg-plum/90 font-medium transition-colors">
        Apply & Done
      </button>
    </div>
  );
}

function hasColors(colors) {
  return colors?.primary?.[0]?.hex || colors?.secondary?.[0]?.hex;
}

function ConflictRow({ label, children }) {
  return (
    <div>
      <h4 className="text-xs uppercase tracking-wider text-slate/60 mb-2">{label}</h4>
      <div className="grid grid-cols-2 gap-3">{children}</div>
    </div>
  );
}

function SourceOption({ label, selected, onSelect, children }) {
  return (
    <button
      onClick={onSelect}
      className={`p-3 rounded-lg border-2 transition-all text-left ${
        selected ? "border-plum bg-plum/5" : "border-silver/40 hover:border-slate/40"
      }`}
    >
      <div className="flex items-center gap-2 mb-2">
        <div className={`w-3.5 h-3.5 rounded-full border-2 flex items-center justify-center ${
          selected ? "border-plum" : "border-slate/40"
        }`}>
          {selected && <div className="w-1.5 h-1.5 rounded-full bg-plum" />}
        </div>
        <span className="text-xs font-medium text-ink">{label}</span>
      </div>
      {children}
    </button>
  );
}

function ColorPreview({ colors }) {
  const swatches = [colors?.primary?.[0]?.hex, colors?.secondary?.[0]?.hex].filter(Boolean);
  return (
    <div className="flex items-center gap-2">
      {swatches.map((hex) => (
        <div key={hex} className="flex items-center gap-1.5">
          <div className="w-5 h-5 rounded-full border border-silver/40" style={{ backgroundColor: hex }} />
          <span className="text-[11px] text-slate">{hex}</span>
        </div>
      ))}
    </div>
  );
}

function FontPreview({ fonts }) {
  const display = Array.isArray(fonts) ? fonts.slice(0, 3) : [];
  return (
    <div className="flex flex-wrap gap-1">
      {display.map((font) => (
        <span key={font} className="text-[11px] px-1.5 py-0.5 bg-silver/20 rounded text-ink">{font}</span>
      ))}
    </div>
  );
}
