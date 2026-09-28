"use client";

import { useCallback, useEffect, useRef, useState } from "react";

const AT_TARGET_PX = 4;
/** Read at scroll time, so a setting changed mid-turn is honored on the next row. */
const prefersReducedMotion = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/**
 * The scrollTop that puts the working row on the window's bottom edge, with the finished
 * rows above it. No working row means the bottom. Pure.
 *
 * ⚠️ Not simply the bottom. A checklist sent whole (the plan build, image renders) carries
 * its not-started rows below the working one, so the bottom is the part nobody is waiting
 * on, and past four rows the working row sat above the window.
 */
export function followTop({ rowBottom, clientHeight, scrollHeight }) {
  const bottom = Math.max(0, scrollHeight - clientHeight);
  if (rowBottom == null) return bottom;
  return Math.min(bottom, Math.max(0, rowBottom - clientHeight));
}

/** The last row marked as working, measured in the list's scroll coordinates. */
function targetTop(list) {
  const rows = list.querySelectorAll("[data-follow]");
  const row = rows[rows.length - 1];
  const rowBottom = row
    ? row.getBoundingClientRect().bottom - list.getBoundingClientRect().top + list.scrollTop
    : null;
  return followTop({ rowBottom, clientHeight: list.clientHeight, scrollHeight: list.scrollHeight });
}

/**
 * Keeps a short scrolling list on its working row as rows arrive, a row starts, or a
 * finished row's label rewraps, and says whether anything sits above the fold so the
 * top can fade.
 *
 * ⚠️ Two triggers, because either alone misses a case. A row going from not started to
 * working changes no height, so a ResizeObserver never hears it. That is `followKey`.
 *
 * ⚠️ Following stops only on the reader's own input (a wheel up, a drag), never on a
 * scroll event. A smooth scroll fires scroll events on every frame of the glide, so
 * reading position from them would stop following mid-glide. It resumes once the reader
 * is back at the working row or below it.
 */
export default function useFollowNewest(followKey) {
  const listRef = useRef(null);
  const following = useRef(true);
  const observerRef = useRef(null);
  const [scrolled, setScrolled] = useState(false);

  const follow = useCallback((instant) => {
    const list = listRef.current;
    if (!list || !following.current) return;
    list.scrollTo({ top: targetTop(list), behavior: instant || prefersReducedMotion() ? "auto" : "smooth" });
  }, []);

  /** On the content, not the list: the list's own height is capped, so only the content's changes. */
  const contentRef = useCallback((node) => {
    observerRef.current?.disconnect();
    if (!node || typeof ResizeObserver === "undefined") return;
    let first = true;
    observerRef.current = new ResizeObserver(() => {
      // A list opened with rows already in it lands on the working row, rather than gliding past the rest.
      follow(first);
      first = false;
    });
    observerRef.current.observe(node);
  }, [follow]);

  useEffect(() => { follow(false); }, [followKey, follow]);

  const recheck = (e) => {
    const list = e.currentTarget;
    if (list.scrollTop >= targetTop(list) - AT_TARGET_PX) following.current = true;
  };
  const listProps = {
    ref: listRef,
    onScroll: (e) => { setScrolled(e.currentTarget.scrollTop > 0); recheck(e); },
    onWheel: (e) => { if (e.deltaY < 0) following.current = false; },
    onTouchMove: () => { following.current = false; },
    onTouchEnd: recheck,
  };
  return { listProps, contentRef, scrolled };
}
