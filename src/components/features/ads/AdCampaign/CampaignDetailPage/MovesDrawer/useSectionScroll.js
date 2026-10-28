"use client";

import { useCallback, useRef, useState } from "react";

const sectionsIn = (el) => Array.from(el?.querySelectorAll("[data-section]") || []);

/**
 * Scroll-to and scroll-spy for the drawer's sections (`data-section` blocks).
 *
 * ⚠️ IT SCROLLS THE DRAWER'S OWN BOX, never `scrollIntoView`. That one also scrolls every
 * ancestor that can scroll, overflow-hidden ones included, so a jump inside the drawer could
 * shift the whole panel under the tabs. The box is `relative`, so a section's offsetTop is
 * measured from it.
 */
export function useSectionScroll(first) {
  const ref = useRef(null);
  const [active, setActive] = useState(first);

  const onScroll = useCallback(() => {
    const box = ref.current;
    if (!box) return;
    let current = sectionsIn(box)[0]?.dataset.section;
    for (const el of sectionsIn(box)) {
      if (el.offsetTop <= box.scrollTop + 24) current = el.dataset.section;
    }
    // Scrolled to the end: the last section is the one being read, even if it is short.
    if (box.scrollTop + box.clientHeight >= box.scrollHeight - 2) current = sectionsIn(box).at(-1)?.dataset.section;
    if (current) setActive(current);
  }, []);

  // A frame later, so a section the jump just opened has its height.
  const scrollTo = useCallback((key) => {
    setActive(key);
    requestAnimationFrame(() => {
      const box = ref.current;
      const el = box?.querySelector(`[data-section="${key}"]`);
      if (!el) return;
      const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      box.scrollTo({ top: Math.max(0, el.offsetTop - 16), behavior: still ? "auto" : "smooth" });
    });
  }, []);

  return { ref, active, onScroll, scrollTo };
}
