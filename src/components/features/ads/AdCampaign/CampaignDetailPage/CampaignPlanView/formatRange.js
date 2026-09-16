/** A benchmark band as the owner reads it: "$1.20 to $4.00", "0.8% to 2.0%", "1.5x to 4.0x". */
export function formatRange(low, high, unit) {
  switch (unit) {
    case "rate_pct": return fmtPctRange(low, high);
    case "cost_usd": return `$${low.toFixed(2)} to $${high.toFixed(2)}`;
    case "ratio": return `${low.toFixed(1)}x to ${high.toFixed(1)}x`;
    case "currency_cents": return `$${Math.round(low / 100).toLocaleString()} to $${Math.round(high / 100).toLocaleString()}`;
    case "count": return `${fmtCount(low)} to ${fmtCount(high)}`;
    default: return `${low} to ${high}`;
  }
}

function fmtCount(n) {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return n.toLocaleString();
}

function fmtPctRange(low, high) {
  const max = Math.max(low, high);
  const fmt = max < 1 ? (v) => v.toFixed(2) : max < 5 ? (v) => v.toFixed(1) : (v) => String(Math.round(v));
  return `${fmt(low)}% to ${fmt(high)}%`;
}
