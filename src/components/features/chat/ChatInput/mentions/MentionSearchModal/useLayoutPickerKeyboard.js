"use client";

import { useEffect } from "react";

const COLS = 4;

export function useLayoutPickerKeyboard({
  isOpen,
  triggerType,
  filteredLayouts,
  highlightedLayoutIndex,
  setHighlightedLayoutIndex,
  layoutAspectTab,
  setLayoutAspectTab,
  handleSelect,
  layoutItemRefs,
  LAYOUT_ASPECT_TABS,
}) {
  // Arrow keys + Enter for layout navigation
  useEffect(() => {
    if (!isOpen || triggerType !== "layout") return;

    const onKeyDown = (e) => {
      if (e.key === "Tab") {
        e.preventDefault();
        const tabIndex = LAYOUT_ASPECT_TABS.findIndex((t) => t.key === layoutAspectTab);
        const nextIndex = e.shiftKey
          ? (tabIndex - 1 + LAYOUT_ASPECT_TABS.length) % LAYOUT_ASPECT_TABS.length
          : (tabIndex + 1) % LAYOUT_ASPECT_TABS.length;
        setLayoutAspectTab(LAYOUT_ASPECT_TABS[nextIndex].key);
        setHighlightedLayoutIndex(0);
        return;
      }

      if (filteredLayouts.length === 0) return;

      if (["ArrowDown", "ArrowUp", "ArrowLeft", "ArrowRight", "Enter"].includes(e.key)) {
        e.preventDefault();
      }

      if (e.key === "ArrowDown") {
        setHighlightedLayoutIndex((i) => Math.min(i + COLS, filteredLayouts.length - 1));
      } else if (e.key === "ArrowUp") {
        setHighlightedLayoutIndex((i) => Math.max(i - COLS, 0));
      } else if (e.key === "ArrowRight") {
        setHighlightedLayoutIndex((i) => Math.min(i + 1, filteredLayouts.length - 1));
      } else if (e.key === "ArrowLeft") {
        setHighlightedLayoutIndex((i) => Math.max(i - 1, 0));
      } else if (e.key === "Enter") {
        const layout = filteredLayouts[highlightedLayoutIndex];
        if (layout) {
          handleSelect(layout);
        }
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    isOpen,
    triggerType,
    filteredLayouts,
    highlightedLayoutIndex,
    layoutAspectTab,
    setLayoutAspectTab,
    handleSelect,
    setHighlightedLayoutIndex,
    LAYOUT_ASPECT_TABS,
  ]);

  // Scroll highlighted item into view
  useEffect(() => {
    if (!isOpen || triggerType !== "layout" || layoutItemRefs.current[highlightedLayoutIndex] == null)
      return;
    layoutItemRefs.current[highlightedLayoutIndex]?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [isOpen, triggerType, highlightedLayoutIndex, layoutItemRefs]);
}
