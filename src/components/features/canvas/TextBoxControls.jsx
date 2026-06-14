"use client";

import ColorPopover from "@/components/ui/ColorPopover";

const BORDER_SIZES = [0, 2, 4, 8, 16];
const ROUNDNESS = [0, 4, 8, 16, 24, 40];

const selectCls = "px-1 py-1 text-xs bg-slate/10 rounded border-none outline-none hover:bg-slate/20 transition-colors";

/**
 * Background + border controls for a selected text layer (studio only). Adds a
 * box behind the text: fill color + opacity, border color + size, and corner
 * roundness. Styles are off by default, so plain text stays plain.
 */
export default function TextBoxControls({ layer, onStyleChange }) {
  const style = layer?.style || {};
  const bgOpacityPct = Math.round((style.backgroundOpacity ?? 1) * 100);

  return (
    <div className="flex flex-col gap-2 px-3 py-2 bg-paper/80 backdrop-blur-sm border border-slate/15 rounded-lg shadow-sm">
      {/* Background color */}
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] text-slate/70">Background</span>
        <ColorPopover value={style.backgroundColor || "#ffffff"} onChange={(c) => onStyleChange({ backgroundColor: c })} />
      </div>

      {/* Background opacity */}
      <div className="flex items-center gap-1.5">
        <span className="text-[11px] text-slate/70 w-14">Opacity</span>
        <input
          type="range"
          min={0}
          max={100}
          value={bgOpacityPct}
          onChange={(e) => onStyleChange({ backgroundOpacity: Number(e.target.value) / 100 })}
          className="flex-1 accent-plum"
        />
        <span className="text-[11px] tabular-nums text-slate/60 w-8 text-right">{bgOpacityPct}%</span>
      </div>

      {/* Border color + size */}
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] text-slate/70">Border</span>
        <div className="flex items-center gap-1.5">
          <ColorPopover value={style.borderColor || "#000000"} onChange={(c) => onStyleChange({ borderColor: c })} />
          <select value={style.borderWidth ?? 0} onChange={(e) => onStyleChange({ borderWidth: Number(e.target.value) })} className={selectCls}>
            {BORDER_SIZES.map((w) => (
              <option key={w} value={w}>{w === 0 ? "None" : `${w}px`}</option>
            ))}
          </select>
        </div>
      </div>

      {/* Corner roundness */}
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] text-slate/70">Roundness</span>
        <select value={style.borderRadius ?? 0} onChange={(e) => onStyleChange({ borderRadius: Number(e.target.value) })} className={selectCls}>
          {ROUNDNESS.map((r) => (
            <option key={r} value={r}>{r === 0 ? "None" : `${r}px`}</option>
          ))}
        </select>
      </div>
    </div>
  );
}
