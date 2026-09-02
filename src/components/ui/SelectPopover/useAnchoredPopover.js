"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

/**
 * The shared machinery behind a popover that is portalled out of its panel.
 *
 * ⚠️ A PORTALLED LIST HAS TO BE TOLD EVERYTHING ITS ANCHOR KNOWS. Escaping the
 * panel's two clipping ancestors is the point, and the price is that the list no
 * longer inherits position, no longer counts as "inside" the control for a
 * click-outside test, and — the one that bit — no longer disappears when its own
 * surface is hidden. Three separate ways to get it wrong, all silent. Both
 * popovers in the Research panel need the same three answers, so they share one.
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
   * ⚠️ IT CLOSES WHEN ITS ANCHOR STOPS BEING VISIBLE, AND THAT IS NOT OPTIONAL
   * ONCE IT IS PORTALLED. The Research panel keeps both tabs mounted and toggles
   * `display`, and a portal lives in <body> — so a product list left open on one
   * tab kept floating over the OTHER tab after switching, an "Add a product"
   * button hovering over the Ad Library. The same is true of switching panels.
   * An IntersectionObserver fires for a display:none ancestor, which neither
   * scroll nor resize does.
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
   * ⚠️ THE OUTSIDE CHECK HAS TO KNOW ABOUT THE PORTAL. Testing the anchor alone
   * counts a mousedown on a row as "outside": the popover unmounts before the
   * click lands and choosing anything does nothing at all. Both halves of the
   * control are the control.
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
