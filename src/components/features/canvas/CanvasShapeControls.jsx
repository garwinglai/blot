"use client";

const BORDER_WIDTHS = [0, 2, 4, 8, 16, 32];
const QUICK_FILLS = ["#6366f1", "#ef4444", "#22c55e", "#1a1a1a", "#ffffff"];

/**
 * Style bar for a selected shape layer — fill color, border color + width, and
 * opacity (transparency). Mirrors the text controls bar's look so the two read
 * as one system. onStyleChange patches layer.style; onOpacityChange sets the
 * layer-level opacity (0–1).
 */
export default function CanvasShapeControls({ layer, onStyleChange, onOpacityChange }) {
  const style = layer?.style || {};
  const opacityPct = Math.round((layer?.opacity ?? 1) * 100);

  return (
    <div className="flex items-center gap-3 px-3 py-1.5 bg-paper/80 backdrop-blur-sm border border-slate/15 rounded-lg shadow-sm">
      {/* Fill */}
      <div className="flex items-center gap-1">
        <span className="text-[11px] text-slate/70">Fill</span>
        {QUICK_FILLS.map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => onStyleChange({ fill: c })}
            className={`w-5 h-5 rounded-full border transition-transform ${
              style.fill === c ? "border-plum scale-110" : "border-slate/30 hover:scale-110"
            }`}
            style={{ backgroundColor: c }}
          />
        ))}
        <input
          type="color"
          value={style.fill || "#6366f1"}
          onChange={(e) => onStyleChange({ fill: e.target.value })}
          className="w-5 h-5 rounded border-none p-0 hover:ring-1 hover:ring-slate/30"
        />
      </div>

      {/* Border color + width */}
      <div className="flex items-center gap-1.5">
        <span className="text-[11px] text-slate/70">Border</span>
        <input
          type="color"
          value={style.stroke || "#1a1a1a"}
          onChange={(e) => onStyleChange({ stroke: e.target.value })}
          className="w-5 h-5 rounded border-none p-0 hover:ring-1 hover:ring-slate/30"
        />
        <select
          value={style.strokeWidth ?? 0}
          onChange={(e) => onStyleChange({ strokeWidth: Number(e.target.value) })}
          className="px-1 py-1 text-xs bg-slate/10 rounded border-none outline-none hover:bg-slate/20 transition-colors"
        >
          {BORDER_WIDTHS.map((w) => (
            <option key={w} value={w}>{w === 0 ? "None" : `${w}px`}</option>
          ))}
        </select>
      </div>

      {/* Opacity */}
      <div className="flex items-center gap-1.5">
        <span className="text-[11px] text-slate/70">Opacity</span>
        <input
          type="range"
          min={0}
          max={100}
          value={opacityPct}
          onChange={(e) => onOpacityChange(Number(e.target.value) / 100)}
          className="w-16 accent-plum"
        />
        <span className="text-[11px] tabular-nums text-slate/60 w-8 text-right">{opacityPct}%</span>
      </div>
    </div>
  );
}
