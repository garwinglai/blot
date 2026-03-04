"use client";

const STATUS_CONFIG = {
  active: {
    color: "bg-emerald-500",
    label: "Pixel Active",
    tooltip: "Your Meta Pixel is active -- we can track purchases and optimize for sales.",
  },
  cold_start: {
    color: "bg-amber-400",
    label: "Pixel Cold Start",
    tooltip: "Your Meta Pixel hasn't sent events recently. We'll start with traffic campaigns to build signal.",
  },
  stale: {
    color: "bg-amber-400",
    label: "Pixel Stale",
    tooltip: "Your Meta Pixel hasn't fired in a few days. We'll use traffic optimization until it's active again.",
  },
  missing: {
    color: "bg-red-400",
    label: "No Pixel",
    tooltip: "No Meta Pixel detected. We'll optimize for link clicks instead of conversions.",
    helpUrl: "https://www.facebook.com/business/help/952192354843755",
  },
};

export default function PixelStatusBadge({ status }) {
  const config = STATUS_CONFIG[status];
  if (!config) return null;

  return (
    <div className="group relative inline-flex items-center gap-1.5 mt-1">
      <span className={`w-2 h-2 rounded-full ${config.color}`} />
      <span className="text-xs text-slate">{config.label}</span>
      {config.helpUrl && (
        <a href={config.helpUrl} target="_blank" rel="noopener noreferrer" className="text-xs text-blue-500 hover:underline">
          Set up Pixel
        </a>
      )}
      <div className="absolute bottom-full left-0 mb-1.5 hidden group-hover:block z-10">
        <div className="bg-white rounded-md shadow-lg border border-slate/20 px-3 py-2 text-xs text-ink max-w-xs">
          {config.tooltip}
        </div>
      </div>
    </div>
  );
}
