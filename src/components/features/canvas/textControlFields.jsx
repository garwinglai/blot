"use client";

import { useState } from "react";
import CanvasFontPicker from "@/components/features/home/CanvasEditor/CanvasFontPicker";

const FONT_SIZES = [16, 20, 24, 32, 40, 48, 64];
const BORDER_SIZES = [0, 2, 4, 8, 16];
const ROUNDNESS = [0, 4, 8, 16, 24, 40];
// Black and white always, because text needs them whatever the brand is. The
// red/blue/green that used to sit here were Tailwind defaults — three colours no
// brand in the product actually uses, offered on top of an ad generated in the
// brand's own palette. Real brand colours go in front of them via `palette`.
const NEUTRALS = ["#1a1a1a", "#ffffff"];
const FALLBACK_COLORS = [...NEUTRALS, "#ef4444", "#3b82f6", "#22c55e"];

export const selectCls = "w-full px-2 py-1.5 text-xs bg-slate/10 rounded border-none outline-none hover:bg-slate/20 transition-colors cursor-pointer";

/** Quick swatches + a custom picker. `compact` hides the swatches (just the
 *  picker, for the title row). `onClear` adds a transparent / "none" button. */
export function InlineColor({ value, fallback, onChange, compact = false, onClear, cleared = false, palette = [] }) {
  const current = (value || fallback).toLowerCase();
  const brand = (palette || []).filter(Boolean);
  const swatches = compact
    ? []
    : [...new Set(brand.length ? [...brand, ...NEUTRALS] : FALLBACK_COLORS)].slice(0, 6);
  return (
    <div className="flex items-center gap-1.5 flex-wrap">
      {swatches.map((c) => (
        <button
          key={c}
          type="button"
          onClick={() => onChange(c)}
          className={`w-6 h-6 rounded-full border transition-transform ${current === c && !cleared ? "border-plum scale-110" : "border-slate/30 hover:scale-110"}`}
          style={{ backgroundColor: c }}
        />
      ))}
      <input
        type="color"
        value={value || fallback}
        onChange={(e) => onChange(e.target.value)}
        className="w-6 h-6 rounded border-none p-0 cursor-pointer hover:ring-1 hover:ring-slate/30"
      />
      {onClear && (
        <button
          type="button"
          onClick={onClear}
          title="No background"
          aria-label="No background"
          className={`relative w-6 h-6 rounded-full border overflow-hidden transition-transform ${cleared ? "border-plum scale-110" : "border-slate/30 hover:scale-110"}`}
          style={{ background: "repeating-conic-gradient(#d4d4d4 0% 25%, #ffffff 0% 50%) 50% / 7px 7px" }}
        >
          <svg viewBox="0 0 24 24" className="absolute inset-0 w-full h-full">
            <line x1="5" y1="19" x2="19" y2="5" stroke="#ef4444" strokeWidth="2.5" />
          </svg>
        </button>
      )}
    </div>
  );
}

export function FontField({ style, onStyleChange, brandFonts = [] }) {
  const [open, setOpen] = useState(false);
  const fontLabel = (style.fontFamily || "Inter").split(",")[0].replace(/'/g, "");
  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full text-left px-2 py-1.5 text-xs font-medium bg-slate/10 rounded hover:bg-slate/20 transition-colors truncate"
        style={{ fontFamily: style.fontFamily }}
      >
        {fontLabel}
      </button>
      {open && (
        <CanvasFontPicker
          currentFont={fontLabel}
          brandFonts={brandFonts}
          onSelect={(f) => onStyleChange({ fontFamily: f })}
          onClose={() => setOpen(false)}
        />
      )}
    </div>
  );
}

export function SizeField({ style, onStyleChange }) {
  return (
    <select className={selectCls} value={style.fontSize || 32} onChange={(e) => onStyleChange({ fontSize: Number(e.target.value) })}>
      {FONT_SIZES.map((s) => (
        <option key={s} value={s}>{s}px</option>
      ))}
    </select>
  );
}

export function FormatField({ style, onStyleChange, compact = false }) {
  const bold = style.fontWeight === "700";
  const italic = style.fontStyle === "italic";
  const underline = style.textDecoration === "underline";
  const sz = compact ? "w-7 h-7" : "flex-1 h-8";
  return (
    <div className="flex items-center gap-1">
      <button
        type="button"
        onClick={() => onStyleChange({ fontWeight: bold ? "400" : "700" })}
        className={`${sz} rounded text-xs font-bold transition-colors ${bold ? "bg-coal text-cream" : "bg-slate/10 hover:bg-slate/20"}`}
      >
        B
      </button>
      <button
        type="button"
        onClick={() => onStyleChange({ fontStyle: italic ? "normal" : "italic" })}
        className={`${sz} rounded text-xs italic transition-colors ${italic ? "bg-coal text-cream" : "bg-slate/10 hover:bg-slate/20"}`}
      >
        I
      </button>
      <button
        type="button"
        onClick={() => onStyleChange({ textDecoration: underline ? "" : "underline" })}
        className={`${sz} rounded text-xs underline transition-colors ${underline ? "bg-coal text-cream" : "bg-slate/10 hover:bg-slate/20"}`}
      >
        U
      </button>
    </div>
  );
}

const ALIGN_OPTS = [
  { v: "left", d: "M2.5 4.5h11M2.5 8h7M2.5 11.5h11" },
  { v: "center", d: "M2.5 4.5h11M4.5 8h7M2.5 11.5h11" },
  { v: "right", d: "M2.5 4.5h11M6.5 8h7M2.5 11.5h11" },
];

export function AlignField({ style, onStyleChange, compact = false }) {
  const current = style.align || "left";
  const sz = compact ? "w-7 h-7" : "flex-1 h-8";
  return (
    <div className="flex items-center gap-1">
      {ALIGN_OPTS.map(({ v, d }) => (
        <button
          key={v}
          type="button"
          onClick={() => onStyleChange({ align: v })}
          aria-label={`Align ${v}`}
          className={`${sz} flex items-center justify-center rounded transition-colors ${current === v ? "bg-coal text-cream" : "bg-slate/10 hover:bg-slate/20"}`}
        >
          <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" className="w-3.5 h-3.5">
            <path d={d} />
          </svg>
        </button>
      ))}
    </div>
  );
}

export function ColorField({ style, onStyleChange, compact = false, palette = [] }) {
  return <InlineColor value={style.fill} fallback="#1a1a1a" onChange={(c) => onStyleChange({ fill: c })} compact={compact} palette={palette} />;
}

export function FillField({ style, onStyleChange, compact = false, palette = [] }) {
  return (
    <InlineColor
      value={style.backgroundColor}
      fallback="#ffffff"
      onChange={(c) => onStyleChange({ backgroundColor: c })}
      compact={compact}
      palette={palette}
      onClear={() => onStyleChange({ backgroundColor: null })}
      cleared={!style.backgroundColor}
    />
  );
}

export function OpacityField({ style, onStyleChange }) {
  const pct = Math.round((style.backgroundOpacity ?? 1) * 100);
  return (
    <div className="flex items-center gap-2">
      <input
        type="range"
        min={0}
        max={100}
        value={pct}
        onChange={(e) => onStyleChange({ backgroundOpacity: Number(e.target.value) / 100 })}
        className="flex-1 accent-plum"
      />
      <span className="text-[11px] tabular-nums text-slate/60 w-8 text-right">{pct}%</span>
    </div>
  );
}

export function BorderField({ style, onStyleChange, compact = false }) {
  const widthSelect = (
    <select className={selectCls} value={style.borderWidth ?? 0} onChange={(e) => onStyleChange({ borderWidth: Number(e.target.value) })}>
      {BORDER_SIZES.map((w) => (
        <option key={w} value={w}>{w === 0 ? "None" : `${w}px`}</option>
      ))}
    </select>
  );
  // Compact (title-row) layout: color picker + width select both on the title line.
  if (compact) {
    return (
      <div className="flex items-center gap-1.5">
        <InlineColor value={style.borderColor} fallback="#000000" onChange={(c) => onStyleChange({ borderColor: c })} compact />
        <div className="w-[5.75rem]">{widthSelect}</div>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-2">
      <InlineColor value={style.borderColor} fallback="#000000" onChange={(c) => onStyleChange({ borderColor: c })} />
      {widthSelect}
    </div>
  );
}

export function RoundnessField({ style, onStyleChange }) {
  return (
    <select className={selectCls} value={style.borderRadius ?? 0} onChange={(e) => onStyleChange({ borderRadius: Number(e.target.value) })}>
      {ROUNDNESS.map((r) => (
        <option key={r} value={r}>{r === 0 ? "None" : `${r}px`}</option>
      ))}
    </select>
  );
}
