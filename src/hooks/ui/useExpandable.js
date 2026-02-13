"use client";

import { useState, useMemo, useCallback } from "react";

/**
 * Hook for expandable/collapsible lists
 * @param {Array} items - Full list of items
 * @param {number} limit - Number of items to show when collapsed (default: 4)
 * @returns {Object} { displayedItems, isExpanded, hasMore, toggle, expand, collapse }
 */
export function useExpandable(items = [], limit = 4) {
  const [isExpanded, setIsExpanded] = useState(false);

  const hasMore = items.length > limit;

  const displayedItems = useMemo(() => {
    return isExpanded ? items : items.slice(0, limit);
  }, [items, isExpanded, limit]);

  const toggle = useCallback(() => setIsExpanded((prev) => !prev), []);
  const expand = useCallback(() => setIsExpanded(true), []);
  const collapse = useCallback(() => setIsExpanded(false), []);

  return {
    displayedItems,
    isExpanded,
    hasMore,
    toggle,
    expand,
    collapse,
    hiddenCount: Math.max(0, items.length - limit),
  };
}
