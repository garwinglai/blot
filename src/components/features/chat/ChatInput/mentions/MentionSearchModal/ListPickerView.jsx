"use client";

export default function ListPickerView({
  search,
  setSearch,
  filteredOptions,
  handleSelect,
  triggerType,
  searchRef,
  onClose,
}) {
  const triggerChar = triggerType === "aspect" ? "#" : "/";
  const title =
    triggerType === "aspect" ? "Select aspect ratio" : "Select integration";

  return (
    <div className="fixed inset-0 z-[110] flex items-center justify-center">
      <div className="absolute inset-0 bg-ink/20 backdrop-blur-sm" onClick={onClose} />
      <div className="relative bg-paper rounded-2xl shadow-xl border border-silver/30 w-full max-w-md mx-4 overflow-hidden">
        <div className="px-6 pt-6 pb-4">
          <h3 className="text-lg font-medium text-ink text-center">{title}</h3>
        </div>
        <div className="border-t border-silver/30" />
        <div className="px-6 py-4">
          <input
            ref={searchRef}
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={`Search ${triggerType}s...`}
            className="w-full bg-silver/20 rounded-lg px-4 py-2 text-sm text-ink placeholder:text-slate/40 focus:outline-none focus:ring-2 focus:ring-plum/50"
          />
        </div>
        <div className="px-6 pb-6 max-h-64 overflow-y-auto">
          {filteredOptions.length === 0 ? (
            <p className="text-sm text-slate/60 text-center py-4">
              {search ? "No matches found" : `No ${triggerType}s available`}
            </p>
          ) : (
            <div className="space-y-1">
              {filteredOptions.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  onClick={() => handleSelect(option)}
                  className="w-full text-left px-3 py-2 rounded-lg hover:bg-silver/30 transition-colors"
                >
                  <span className="text-ink">{triggerChar}</span>
                  <span className="text-ink">{option.label}</span>
                  {option.meta && (
                    <span className="text-xs text-slate/60 ml-2">{option.meta}</span>
                  )}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
