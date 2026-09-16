"use client";

import { useCallback, useRef, useState } from "react";

const AT_BOTTOM_PX = 4;
const atBottom = (el) => el.scrollHeight - el.scrollTop - el.clientHeight <= AT_BOTTOM_PX;
/** Read at scroll time, so a setting changed mid-turn is honored on the next row. */
const prefersReducedMotion = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/**
 * Keeps a short scrolling list on its newest row as rows arrive or a finished row's
 * label rewraps, and says whether anything sits above the fold so the top can fade.
 *
 * ⚠️ Following stops only on the reader's own input (a wheel up, a drag), never on a
 * scroll event. A smooth scroll to the bottom fires scroll events on every frame short
 * of the bottom, so reading position from them would stop following mid-glide. It
 * resumes once the reader is back at the bottom.
 */
export default function useFollowNewest() {
  const listRef = useRef(null);
  const following = useRef(true);
  const observerRef = useRef(null);
  const [scrolled, setScrolled] = useState(false);

  /** On the content, not the list: the list's own height is capped, so only the content's changes. */
  const contentRef = useCallback((node) => {
    observerRef.current?.disconnect();
    if (!node || typeof ResizeObserver === "undefined") return;
    let first = true;
    observerRef.current = new ResizeObserver(() => {
      const list = listRef.current;
      if (list && following.current) {
        // A list opened with rows already in it lands on the newest, rather than gliding past the rest.
        list.scrollTo({ top: list.scrollHeight, behavior: first || prefersReducedMotion() ? "auto" : "smooth" });
      }
      first = false;
    });
    observerRef.current.observe(node);
  }, []);

  const recheck = (e) => { if (atBottom(e.currentTarget)) following.current = true; };
  const listProps = {
    ref: listRef,
    onScroll: (e) => { setScrolled(e.currentTarget.scrollTop > 0); recheck(e); },
    onWheel: (e) => { if (e.deltaY < 0) following.current = false; },
    onTouchMove: () => { following.current = false; },
    onTouchEnd: recheck,
  };
  return { listProps, contentRef, scrolled };
}
