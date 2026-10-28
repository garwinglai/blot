"use client";

import { useCallback, useRef, useState } from "react";

const MIN = 120;
const STEP = 32;
// The drawer may take most of the panel, but leaves a strip of the page above it showing so
// the owner can still see what the actions are about.
const roomFor = (el) => Math.max(MIN, (el?.closest("section")?.parentElement?.clientHeight || window.innerHeight) * 0.85);

/**
 * The drawer body's height, set by dragging its top edge (or arrow keys on that edge).
 *
 * null until the owner drags: the body then keeps its default cap. Pointer capture keeps the
 * drag alive when the cursor leaves the strip, which it does on the first fast move.
 */
export function useDragHeight() {
  const bodyRef = useRef(null);
  const [height, setHeight] = useState(null);
  const [dragging, setDragging] = useState(false);

  const clamp = useCallback((h) => Math.round(Math.min(roomFor(bodyRef.current), Math.max(MIN, h))), []);

  const onPointerDown = useCallback((e) => {
    if (e.button !== 0 || !bodyRef.current) return;
    e.preventDefault();
    const startY = e.clientY;
    const startH = bodyRef.current.offsetHeight;
    const strip = e.currentTarget;
    strip.setPointerCapture(e.pointerId);
    setDragging(true);
    const move = (ev) => setHeight(clamp(startH + (startY - ev.clientY)));
    const end = () => {
      setDragging(false);
      strip.removeEventListener("pointermove", move);
      strip.removeEventListener("pointerup", end);
      strip.removeEventListener("pointercancel", end);
    };
    strip.addEventListener("pointermove", move);
    strip.addEventListener("pointerup", end);
    strip.addEventListener("pointercancel", end);
  }, [clamp]);

  const onKeyDown = useCallback((e) => {
    if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
    e.preventDefault();
    const from = height ?? bodyRef.current?.offsetHeight ?? MIN;
    setHeight(clamp(from + (e.key === "ArrowUp" ? STEP : -STEP)));
  }, [height, clamp]);

  return { bodyRef, height, dragging, onPointerDown, onKeyDown };
}
