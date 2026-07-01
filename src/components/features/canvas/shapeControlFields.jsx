"use client";

import { InlineColor, selectCls } from "./textControlFields";

const BORDER_WIDTHS = [0, 2, 4, 8, 16, 32];
const ROUNDNESS = [0, 4, 8, 16, 24, 40];

export function ShapeFillField({ style, onStyleChange }) {
  return <InlineColor value={style.fill} fallback="#6366f1" onChange={(c) => onStyleChange({ fill: c })} />;
}

export function ShapeBorderField({ style, onStyleChange }) {
  return (
    <div className="flex flex-col gap-2">
      <InlineColor value={style.stroke} fallback="#1a1a1a" onChange={(c) => onStyleChange({ stroke: c })} />
      <select className={selectCls} value={style.strokeWidth ?? 0} onChange={(e) => onStyleChange({ strokeWidth: Number(e.target.value) })}>
        {BORDER_WIDTHS.map((w) => (
          <option key={w} value={w}>{w === 0 ? "None" : `${w}px`}</option>
        ))}
      </select>
    </div>
  );
}

export function ShapeRoundnessField({ style, onStyleChange }) {
  return (
    <select className={selectCls} value={style.cornerRadius ?? 0} onChange={(e) => onStyleChange({ cornerRadius: Number(e.target.value) })}>
      {ROUNDNESS.map((r) => (
        <option key={r} value={r}>{r === 0 ? "None" : `${r}px`}</option>
      ))}
    </select>
  );
}

export function ShapeOpacityField({ layer, onOpacityChange }) {
  const pct = Math.round((layer?.opacity ?? 1) * 100);
  return (
    <div className="flex items-center gap-2">
      <input
        type="range"
        min={0}
        max={100}
        value={pct}
        onChange={(e) => onOpacityChange(Number(e.target.value) / 100)}
        className="flex-1 accent-plum"
      />
      <span className="text-[11px] tabular-nums text-slate/60 w-8 text-right">{pct}%</span>
    </div>
  );
}
