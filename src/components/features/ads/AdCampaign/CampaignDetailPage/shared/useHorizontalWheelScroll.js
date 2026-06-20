import { useEffect, useRef } from "react";

/**
 * Lets a horizontally-overflowing container scroll sideways with a vertical
 * mouse wheel while the cursor is over it. Returns a ref to attach to the
 * scroll container.
 *
 * Only translates a dominant vertical wheel, and only when there's no vertical
 * scrolling left to do — so tall lists still scroll normally and trackpad
 * horizontal gestures (deltaX) keep their native behavior.
 */
export function useHorizontalWheelScroll() {
  const ref = useRef(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const onWheel = (e) => {
      if (el.scrollWidth <= el.clientWidth) return; // nothing to scroll sideways
      if (el.scrollHeight > el.clientHeight) return; // let vertical scroll win
      if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return; // already horizontal
      el.scrollLeft += e.deltaY;
      e.preventDefault();
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  return ref;
}
