"use client";

import { MagnifyingGlassIcon } from "@heroicons/react/24/outline";
import LayoutWireframe from "../LayoutWireframe";
import AutoLayoutButton from "./AutoLayoutButton";

export default function LayoutPickerView({
  search,
  setSearch,
  layoutAspectTab,
  setLayoutAspectTab,
  filteredLayouts,
  handleSelect,
  LAYOUT_ASPECT_TABS,
  searchRef,
  onClose,
  highlightedLayoutIndex,
  onHighlightLayoutIndex,
  layoutItemRefs,
}) {
  return (
    <div className="fixed inset-0 z-[110] flex items-center justify-center">
      <div className="absolute inset-0 bg-ink/20 backdrop-blur-sm" onClick={onClose} />
      <div className="relative bg-paper rounded-2xl shadow-xl border border-silver/30 w-full max-w-4xl mx-4 overflow-visible flex flex-col h-[520px] max-h-[85vh]">
        <div className="flex-shrink-0 px-6 pt-5 pb-4 relative overflow-visible">
          <h3 className="text-lg font-medium text-ink text-center">Select a layout</h3>
          <AutoLayoutButton
            onSelect={() =>
              handleSelect({ type: "layout", id: null, label: "Auto Layout", insertText: "~auto_layout" })
            }
          />
          <div className="flex items-center justify-center gap-5 mt-3 text-xs text-slate">
            <span className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-sm bg-plum/20 border border-plum/35" />
              Hook
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-sm bg-slate/15 border border-slate/35" />
              Context
            </span>
            <span className="flex items-center gap-1.5">
              <span
                className="w-2 h-2 rounded-sm border border-slate/35 bg-silver/30"
                style={{
                  backgroundImage:
                    "repeating-linear-gradient(-45deg, transparent, transparent 1px, rgba(0,0,0,0.06) 1px, rgba(0,0,0,0.06) 2px)",
                }}
              />
              Image
            </span>
          </div>
        </div>
        <div className="flex-1 min-h-0 mx-4 mb-4 flex flex-col bg-silver/20 rounded-xl border border-silver/30 overflow-hidden">
          <div className="flex-shrink-0 border-b border-silver/30 p-3">
            <div className="flex items-center justify-between gap-4 flex-wrap">
              <div className="flex items-center gap-2">
                <div className="flex gap-1 bg-silver/50 rounded-lg p-1">
                  {LAYOUT_ASPECT_TABS.map((tab) => (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => setLayoutAspectTab(tab.key)}
                      className={`px-3 py-1 text-xs font-medium rounded-md transition-colors ${
                        layoutAspectTab === tab.key ? "bg-paper text-ink shadow-sm" : "text-slate hover:text-ink"
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
                <span className="text-[10px] text-slate/70 whitespace-nowrap">Tab →</span>
              </div>
              <div className="relative flex-1 min-w-[120px] max-w-[180px]">
                <MagnifyingGlassIcon className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate" />
                <input
                  ref={searchRef}
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search layouts..."
                  className="w-full pl-8 pr-3 py-1.5 bg-paper border border-silver/50 rounded-lg text-xs text-ink placeholder:text-slate outline-none focus:border-slate transition-colors"
                />
              </div>
            </div>
          </div>
          <div className="flex-1 min-h-0 p-3 overflow-y-auto">
            {filteredLayouts.length === 0 ? (
              <p className="text-sm text-slate/60 text-center py-8">
                {search ? "No matches found" : "No layouts available"}
              </p>
            ) : (
              <div className="grid grid-cols-3 sm:grid-cols-4 gap-3">
                {filteredLayouts.map((layout, index) => {
                  const isHighlighted = index === highlightedLayoutIndex;
                  return (
                  <button
                    key={layout.id}
                    ref={(el) => { layoutItemRefs.current[index] = el; }}
                    type="button"
                    onClick={() => handleSelect(layout)}
                    onMouseEnter={() => onHighlightLayoutIndex?.(index)}
                    className={`group bg-silver/20 rounded-lg overflow-hidden transition-all text-left focus:outline-none focus:ring-2 focus:ring-plum/30 ${
                      isHighlighted
                        ? "border-plum ring-2 ring-plum/30 shadow-md"
                        : "border border-silver/50 hover:border-slate hover:shadow-sm"
                    }`}
                  >
                    <div className="p-2">
                      <LayoutWireframe
                        slots={layout.slots}
                        aspectRatio={layout.aspectRatio}
                        className="rounded border-slate/30 group-hover:border-slate/50 transition-colors"
                      />
                    </div>
                    <div className="p-2 border-t border-silver/50">
                      <p className="text-xs text-ink line-clamp-2 group-hover:text-plum transition-colors">
                        {layout.label}
                      </p>
                      <p className="text-[10px] text-slate/80 mt-0.5">{layout.aspectRatio}</p>
                    </div>
                  </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
