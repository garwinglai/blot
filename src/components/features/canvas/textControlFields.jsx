"use client";

import { useState } from "react";
import CanvasFontPicker from "@/components/features/home/CanvasEditor/CanvasFontPicker";

const FONT_SIZES = [16, 20, 24, 32, 40, 48, 64];
const BORDER_SIZES = [0, 2, 4, 8, 16];
const ROUNDNESS = [0, 4, 8, 16, 24, 40];
const QUICK_COLORS = ["#1a1a1a", "#ffffff", "#ef4444", "#3b82f6", "#22c55e"];

export const selectCls = "w-full px-2 py-1.5 text-xs bg-slate/10 rounded border-none outline-none hover:bg-slate/20 transition-colors cursor-pointer";

/** Quick swatches + a custom picker — used by every color control. */
export function InlineColor({ value, fallback, onChange }) {
  const current = (value || fallback).toLowerCase();
  return (
    <div className="flex items-center gap-1.5 flex-wrap">
      {QUICK_COLORS.map((c) => (
        <button
          key={c}
          type="button"
          onClick={() => onChange(c)}
          className={`w-6 h-6 rounded-full border transition-transform ${current === c ? "border-plum scale-110" : "border-slate/30 hover:scale-110"}`}
          style={{ backgroundColor: c }}
        />
      ))}
      <input
        type="color"
        value={value || fallback}
        onChange={(e) => onChange(e.target.value)}
        className="w-6 h-6 rounded border-none p-0 cursor-pointer hover:ring-1 hover:ring-slate/30"
      />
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
    </div>
  );
}

export function ColorField({ style, onStyleChange }) {
  return <InlineColor value={style.fill} fallback="#1a1a1a" onChange={(c) => onStyleChange({ fill: c })} />;
}

export function FillField({ style, onStyleChange }) {
  return <InlineColor value={style.backgroundColor} fallback="#ffffff" onChange={(c) => onStyleChange({ backgroundColor: c })} />;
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

export function BorderField({ style, onStyleChange }) {
  return (
    <div className="flex flex-col gap-2">
      <InlineColor value={style.borderColor} fallback="#000000" onChange={(c) => onStyleChange({ borderColor: c })} />
      <select className={selectCls} value={style.borderWidth ?? 0} onChange={(e) => onStyleChange({ borderWidth: Number(e.target.value) })}>
        {BORDER_SIZES.map((w) => (
          <option key={w} value={w}>{w === 0 ? "None" : `${w}px`}</option>
        ))}
      </select>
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
