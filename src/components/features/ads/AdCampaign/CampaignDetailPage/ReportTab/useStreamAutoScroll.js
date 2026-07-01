"use client";

import { useEffect, useRef } from "react";

const REPIN_PX = 24; // must be essentially AT the bottom to re-arm the follow

/**
 * Follow streaming content to the bottom of a scroll container, while yielding to the user.
 * While `active`, each streamed `content` change sticks us to the bottom — UNLESS the user
 * scrolls UP, which stops the follow at once. Returning to the very bottom re-arms it.
 *
 * Two things make this robust:
 *
 *  1. Unpin from INPUT events (wheel / touch), NOT the 'scroll' event. While following we
 *     rewrite scrollTop to the bottom on every chunk, and the browser coalesces that with the
 *     user's move into one 'scroll' that reads "at the bottom" — so a position/direction check
 *     can never see the up-scroll. Input events fire on the gesture itself, before our writes.
 *
 *  2. Bind those listeners in an effect keyed on `active`, not on mount. The parent
 *     early-returns a loading state before it mounts the scroll container, so a mount-time
 *     effect runs with ref.current === null and silently binds nothing, never retrying.
 *     `active` only turns true once the report (and its container) is rendered.
 *
 * @param {React.RefObject<HTMLElement>} ref - the scroll container
 * @param {boolean} active - true while content is streaming
 * @param {*} content - changes on each streamed chunk (drives the scroll)
 */
export function useStreamAutoScroll(ref, active, content) {
  const pinnedRef = useRef(true);

  useEffect(() => {
    if (!active) return undefined;
    const el = ref.current;
    if (!el) return undefined;
    pinnedRef.current = true; // a fresh stream follows from the start

    const release = () => {
      pinnedRef.current = false;
    };
    const onWheel = (e) => {
      if (e.deltaY < 0) release(); // wheeling up = taking control
    };
    let touchY = null;
    const onTouchStart = (e) => {
      touchY = e.touches[0]?.clientY ?? null;
    };
    const onTouchMove = (e) => {
      const y = e.touches[0]?.clientY;
      if (y != null && touchY != null && y > touchY + 2) release(); // finger down = scroll up
      touchY = y;
    };
    // Re-arm only once the user is back at the very bottom. No programmatic writes happen
    // while unpinned, so this reading is the user's true position (no coalescing to fight).
    const onScroll = () => {
      pinnedRef.current = el.scrollHeight - el.scrollTop - el.clientHeight <= REPIN_PX;
    };

    el.addEventListener("wheel", onWheel, { passive: true });
    el.addEventListener("touchstart", onTouchStart, { passive: true });
    el.addEventListener("touchmove", onTouchMove, { passive: true });
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      el.removeEventListener("wheel", onWheel);
      el.removeEventListener("touchstart", onTouchStart);
      el.removeEventListener("touchmove", onTouchMove);
      el.removeEventListener("scroll", onScroll);
    };
  }, [ref, active]);

  // Each streamed chunk: if still pinned, stick to the bottom.
  useEffect(() => {
    if (!active) return;
    const el = ref.current;
    if (el && pinnedRef.current) el.scrollTop = el.scrollHeight;
  }, [ref, active, content]);
}
