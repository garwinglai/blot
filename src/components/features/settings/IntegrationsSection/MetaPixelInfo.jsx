"use client";

const STATUS_CONFIG = {
  active: { color: "bg-emerald-500", label: "Pixel Active" },
  cold_start: { color: "bg-amber-400", label: "Pixel Cold Start" },
  stale: { color: "bg-amber-400", label: "Pixel Stale" },
  missing: { color: "bg-red-400", label: "No Pixel" },
};

export default function MetaPixelInfo({ metadata, onSelectPixel }) {
  if (!metadata) return null;

  const { pixel_id, pixel_name, pixel_status, pixel_shared } = metadata;
  const isConnected = pixel_id && pixel_status;
  const status = isConnected ? pixel_status : "missing";
  const config = STATUS_CONFIG[status] || STATUS_CONFIG.missing;

  return (
    <div className="relative mt-3 pt-3 border-t border-slate/15">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className={`w-2 h-2 rounded-full ${config.color}`} />
            <span className="text-xs text-slate">{config.label}</span>
          </div>
          {isConnected ? (
            <p className="text-xs text-ink truncate mt-0.5">{pixel_name}</p>
          ) : (
            <p className="text-xs text-slate/70 mt-0.5">No pixel selected</p>
          )}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {isConnected && pixel_shared === false && (
            <button onClick={onSelectPixel} className="text-xs text-amber-500 hover:underline">
              Retry share
            </button>
          )}
          <button onClick={onSelectPixel} className="text-xs text-plum hover:underline">
            {isConnected ? "Change" : "Connect Pixel"}
          </button>
        </div>
      </div>
    </div>
  );
}
