"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { motion } from "motion/react";

/** Where the thumbnail is heading, and how big it lands. */
const LANDING_PX = 44;
const DURATION_S = 0.5;

/**
 * The clicked ad, flying from the wall into the composer. It shows a real state
 * change: the creative moving from the panel to the composer.
 *
 * ⚠️ Animates `transform` and `opacity` only. top/left/width would lay out and
 * paint every frame over a wall of decoding images.
 *
 * ⚠️ Portalled, fixed and pointer-events-none. The panel clips, so an in-tree
 * flyer is cut off at its edge, and the flyer must never eat a click.
 *
 * It cannot report failure, so nothing may depend on it. The attach has already
 * happened, and a missing target or a broken image just skips the flight.
 */
export default function AdFlightOverlay({ flight, onDone }) {
  const [target, setTarget] = useState(null);

  /**
   * The target is measured when the flight starts. The composer's image row has
   * no height until the optimistic thumbnail expands it, and the expanded
   * position is where the flight should end.
   */
  useEffect(() => {
    if (!flight) { setTarget(null); return; }
    const el = document.querySelector("[data-composer-anchor]");
    if (!el) { onDone(); return; }
    const r = el.getBoundingClientRect();
    // Left edge of the row, vertically centred on it — where the first thumbnail
    // sits. A zero-height row (nothing in it yet) still gives the right y.
    setTarget({ x: r.left + LANDING_PX / 2, y: r.top + Math.max(r.height, LANDING_PX) / 2 });
  }, [flight, onDone]);

  if (!flight || !target) return null;

  const { from, src } = flight;
  const fromCx = from.left + from.width / 2;
  const fromCy = from.top + from.height / 2;

  return createPortal((
    <motion.img
      key={flight.key}
      src={src}
      alt=""
      aria-hidden
      initial={{ x: 0, y: 0, scale: 1, opacity: 0.95 }}
      animate={{
        x: target.x - fromCx,
        y: target.y - fromCy,
        scale: LANDING_PX / Math.max(from.width, 1),
        opacity: 0,
      }}
      // A long tail on the easing so it leaves fast and settles into the row
      // rather than arriving at full speed and vanishing. The fade is held back
      // (easeIn) so the thumbnail is still solid for most of the trip — fading
      // linearly makes it disappear halfway and read as a glitch.
      transition={{
        duration: DURATION_S,
        ease: [0.22, 1, 0.36, 1],
        opacity: { duration: DURATION_S, ease: "easeIn" },
      }}
      onAnimationComplete={onDone}
      // An image that fails to load would otherwise hang the flight on a broken
      // icon until its animation finished.
      onError={onDone}
      style={{
        position: "fixed",
        top: from.top,
        left: from.left,
        width: from.width,
        height: from.height,
        objectFit: "cover",
        borderRadius: 10,
        pointerEvents: "none",
        zIndex: 200,
        boxShadow: "0 12px 32px rgba(15,23,42,0.28)",
      }}
    />
  ), document.body);
}
