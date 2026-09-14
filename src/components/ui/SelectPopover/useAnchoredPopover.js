"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

/**
 * The shared machinery behind a popover that is portalled out of its panel.
 *
 * ⚠️ A portalled list has to be told everything its anchor knows. Escaping the
 * panel's clipping ancestors means the list no longer inherits position, no
 * longer counts as "inside" the control for a click-outside test, and no
 * longer disappears when its own surface is hidden. All three fail silently.
 */
export function useAnchoredPopover() {
  const [open, setOpen] = useState(false);
  const [rect, setRect] = useState(null);
  const anchorRef = useRef(null);
  const floatRef = useRef(null);
  const close = useCallback(() => setOpen(false), []);

  // Measured rather than inherited, and re-measured so the list does not float
  // away from its anchor when the page moves under it. `true` catches scrolls in
  // ancestor containers — in a panel, the ancestor is the only thing that scrolls.
  useLayoutEffect(() => {
    if (!open) return undefined;
    const measure = () => {
      const el = anchorRef.current;
      if (el) setRect(el.getBoundingClientRect());
    };
    measure();
    window.addEventListener("scroll", measure, true);
    window.addEventListener("resize", measure);
    return () => {
      window.removeEventListener("scroll", measure, true);
      window.removeEventListener("resize", measure);
    };
  }, [open]);

  /**
   * ⚠️ Closes when its anchor stops being visible. A portal lives in <body>, so
   * a tabbed panel that keeps tabs mounted and toggles `display` would leave a
   * list floating over whatever is now showing. An IntersectionObserver fires
   * for a display:none ancestor, which neither scroll nor resize does.
   */
  useEffect(() => {
    if (!open) return undefined;
    const el = anchorRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return undefined;
    const io = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) close();
    });
    io.observe(el);
    return () => io.disconnect();
  }, [open, close]);

  /**
   * ⚠️ The outside check has to know about the portal. Testing the anchor alone
   * counts a mousedown on a row as "outside", unmounting the popover before the
   * click lands. Both halves (anchor and portalled list) are the control.
   */
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => {
      if (anchorRef.current?.contains(e.target)) return;
      if (floatRef.current?.contains(e.target)) return;
      close();
    };
    // Escape closes it, which no pointer listener covers.
    const onKey = (e) => { if (e.key === "Escape") close(); };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, close]);

  return { open, setOpen, close, rect, anchorRef, floatRef };
}
