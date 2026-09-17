"use client";

import { useState, useLayoutEffect } from "react";
import { columnCountFor } from "./masonryColumns";

/**
 * The masonry column count for a resizable panel. Returns a ref callback for the
 * scroller and the count.
 *
 * Measured in a layout effect so the first paint already has the right number of
 * columns, then kept current with a ResizeObserver as the panel is dragged.
 */
export default function useColumnCount() {
  const [el, setEl] = useState(null);
  const [count, setCount] = useState(1);

  useLayoutEffect(() => {
    if (!el) return;
    const style = getComputedStyle(el);
    const padding = parseFloat(style.paddingLeft) + parseFloat(style.paddingRight);
    setCount(columnCountFor(el.clientWidth - padding));

    const observer = new ResizeObserver(([entry]) => {
      setCount(columnCountFor(entry.contentRect.width));
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [el]);

  return [setEl, count];
}
