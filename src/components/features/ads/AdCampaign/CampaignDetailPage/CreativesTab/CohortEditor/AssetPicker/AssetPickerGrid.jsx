"use client";

/**
 * Asset library grid for the picker. Pure-presentational: receives a
 * filtered list of assets + onSelect handler.
 *
 * Each tile shows: thumbnail, file name (truncated), aspect-ratio hint,
 * resolution-score badge when low (<50).
 */
export default function AssetPickerGrid({
  assets,
  selectedId,
  onSelect,
  isLoading,
}) {
  if (isLoading) {
    return <p className="text-[12px] text-slate/60 py-6 text-center">Loading assets…</p>;
  }
  if (!assets || assets.length === 0) {
    return (
      <div className="py-10 text-center">
        <p className="text-[13px] text-slate">No assets in your library yet.</p>
        <p className="text-[11px] text-slate/60 mt-1">Upload one or drop a file in chat.</p>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-4 gap-2">
      {assets.map((a) => {
        const isSelected = a.id === selectedId;
        const lowRes = typeof a.resolution_score === "number" && a.resolution_score < 50;
        return (
          <button
            key={a.id}
            type="button"
            onClick={() => onSelect(a)}
            className={`group relative aspect-square rounded-md overflow-hidden border-2 transition-all ${
              isSelected ? "border-plum ring-2 ring-plum/30" : "border-slate/15 hover:border-slate"
            }`}
          >
            {a.url ? (
              <img
                src={a.url}
                alt={a.file_name || "Asset"}
                className="w-full h-full object-cover bg-slate/5"
              />
            ) : (
              <div className="w-full h-full bg-slate/10" />
            )}
            {lowRes && (
              <span className="absolute top-1 right-1 text-[8px] bg-apricot/90 text-white px-1.5 py-0.5 rounded font-semibold">
                LOW RES
              </span>
            )}
            <span className="absolute bottom-0 left-0 right-0 text-[10px] text-white bg-ink/70 px-1.5 py-0.5 truncate text-left">
              {a.file_name || "Untitled"}
            </span>
          </button>
        );
      })}
    </div>
  );
}
