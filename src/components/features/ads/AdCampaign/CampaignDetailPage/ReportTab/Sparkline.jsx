"use client";

/**
 * Tiny inline sparkline. Inherits color via currentColor, so set the line color
 * with a text-* class on the parent. Optional area fill and dashed target line.
 * Renders nothing below two points (a single dot is noise, not a trend).
 */
export default function Sparkline({ data = [], width = 96, height = 26, fill = false, target = null }) {
  if (!data || data.length < 2) return null;
  const lo = Math.min(...data, target ?? Infinity);
  const hi = Math.max(...data, target ?? -Infinity);
  const range = hi - lo || 1;
  const x = (i) => (i / (data.length - 1)) * (width - 2) + 1;
  const y = (v) => height - 2 - ((v - lo) / range) * (height - 4);
  const pts = data.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  const area = `${x(0).toFixed(1)},${height} ${pts} ${x(data.length - 1).toFixed(1)},${height}`;

  return (
    <svg width={width} height={height} className="block">
      {fill && <polygon points={area} fill="currentColor" opacity="0.1" />}
      {target != null && (
        <line x1="1" x2={width - 1} y1={y(target)} y2={y(target)} stroke="currentColor" strokeDasharray="3 3" opacity="0.3" />
      )}
      <polyline points={pts} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
