"use client";

/**
 * Radio option with brand data preview (colors, fonts, or logo).
 * Reuses the SourceCard visual pattern from the deleted ColorSourcePicker.
 */
export default function SourceOption({ label, selected, onSelect, category, data }) {
  return (
    <button
      onClick={onSelect}
      className={`w-full p-3 rounded-lg border-2 transition-all text-left ${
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
      {category === "colors" && <ColorPreview colors={data} />}
      {category === "fonts" && <FontPreview fonts={data} />}
      {category === "logo" && <LogoPreview logo={data} />}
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
      {swatches.length === 0 && <span className="text-[11px] text-slate/40">No colors</span>}
    </div>
  );
}

function FontPreview({ fonts }) {
  const display = Array.isArray(fonts) ? fonts.slice(0, 3) : fonts?.values?.slice(0, 3) || [];
  return (
    <div className="flex flex-wrap gap-1">
      {display.map((font) => (
        <span key={font} className="text-[11px] px-1.5 py-0.5 bg-silver/20 rounded text-ink">{font}</span>
      ))}
      {display.length === 0 && <span className="text-[11px] text-slate/40">No fonts</span>}
    </div>
  );
}

function LogoPreview({ logo }) {
  if (!logo?.url) return <span className="text-[11px] text-slate/40">No logo</span>;
  return (
    <div className="w-10 h-10 rounded border border-silver/40 overflow-hidden bg-white">
      <img src={logo.url} alt="Logo" className="w-full h-full object-contain" />
    </div>
  );
}
