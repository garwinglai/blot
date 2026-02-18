"use client";

import { useState, useEffect, useRef } from "react";
import { getTemplatesByAspect, getLayoutDisplayName } from "@/lib/layout/resolveTemplate";
import LayoutWireframe from "@/components/features/chat/ChatInput/mentions/LayoutWireframe";
import { LAYOUT_GRID_COLS } from "./constants";

export default function LayoutPickerPopup({ isOpen, onClose, dimensions, onSelect }) {
  const layoutTemplates = getTemplatesByAspect(dimensions) || [];
  const totalCount = 1 + layoutTemplates.length;
  const [highlightedIndex, setHighlightedIndex] = useState(0);
  const itemRefs = useRef([]);

  useEffect(() => {
    if (!isOpen) return;
    setHighlightedIndex(0);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;

    const onKeyDown = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
        return;
      }
      if (totalCount === 0) return;
      if (["ArrowDown", "ArrowUp", "ArrowLeft", "ArrowRight", "Enter"].includes(e.key)) {
        e.preventDefault();
      }
      if (e.key === "ArrowDown") {
        setHighlightedIndex((i) => (i === 0 ? 1 : Math.min(i + LAYOUT_GRID_COLS, totalCount - 1)));
      } else if (e.key === "ArrowUp") {
        setHighlightedIndex((i) => (i <= LAYOUT_GRID_COLS ? 0 : Math.max(i - LAYOUT_GRID_COLS, 0)));
      } else if (e.key === "ArrowRight") {
        setHighlightedIndex((i) => Math.min(i + 1, totalCount - 1));
      } else if (e.key === "ArrowLeft") {
        setHighlightedIndex((i) => Math.max(i - 1, 0));
      } else if (e.key === "Enter") {
        if (highlightedIndex === 0) onSelect("auto_layout");
        else {
          const layout = layoutTemplates[highlightedIndex - 1];
          if (layout) onSelect(layout.id);
        }
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, totalCount, highlightedIndex, layoutTemplates, onSelect, onClose]);

  useEffect(() => {
    if (!isOpen || itemRefs.current[highlightedIndex] == null) return;
    itemRefs.current[highlightedIndex]?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [isOpen, highlightedIndex]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[110] flex items-center justify-center">
      <div className="absolute inset-0 bg-ink/20 backdrop-blur-sm" onClick={onClose} aria-hidden />
      <div className="relative bg-paper rounded-2xl shadow-xl border border-silver/30 w-full max-w-2xl mx-4 overflow-visible flex flex-col max-h-[70vh]">
        <div className="flex-shrink-0 px-6 pt-5 pb-4">
          <h3 className="text-lg font-medium text-ink text-center">Select a layout</h3>
        </div>
        <div className="flex-1 min-h-0 px-4 pb-4 overflow-y-auto">
          <div className="flex gap-2 mb-3">
            <button
              ref={(el) => { itemRefs.current[0] = el; }}
              type="button"
              onClick={() => onSelect("auto_layout")}
              className={`flex-1 flex items-center justify-center gap-2 px-4 py-3 rounded-xl border transition-colors ${
                highlightedIndex === 0
                  ? "border-plum bg-plum/10 text-plum ring-2 ring-plum/30"
                  : "border-silver/50 hover:border-slate text-slate hover:text-ink"
              }`}
            >
              <span className="text-sm font-medium">Auto</span>
            </button>
          </div>
          <div className="grid grid-cols-3 sm:grid-cols-4 gap-3">
            {layoutTemplates.map((layout, idx) => {
              const optionIdx = idx + 1;
              const isHighlighted = optionIdx === highlightedIndex;
              return (
                <button
                  key={layout.id}
                  ref={(el) => { itemRefs.current[optionIdx] = el; }}
                  type="button"
                  onClick={() => onSelect(layout.id)}
                  className={`group rounded-lg overflow-hidden border transition-all text-left ${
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
                    <p className="text-xs text-ink line-clamp-2">{getLayoutDisplayName(layout)}</p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
