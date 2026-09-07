"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { motion } from "motion/react";

/** Where the thumbnail is heading, and how big it lands. */
const LANDING_PX = 44;
const DURATION_S = 0.5;

/**
 * The clicked ad, flying from the wall into the composer.
 *
 * ⚠️ IT IS EVIDENCE, NOT DECORATION, which is the only reason it is allowed to
 * exist (see project_motion_policy: animate what is actually CHANGING). The click
 * moves the creative from one side of the screen to the other — the panel is on
 * the right, the composer bottom-left, and the thumbnail appearing silently down
 * there was a state change with no event attached. This is the event.
 *
 * ⚠️ IT ANIMATES `transform` AND `opacity` ONLY. Animating top/left/width would
 * lay out and paint every frame; x/y/scale composite on the GPU, which is what
 * keeps a 500ms flight smooth over a wall of decoding images.
 *
 * ⚠️ IT IS PORTALLED, FIXED AND pointer-events-none. The panel clips twice over,
 * so an in-tree flyer would be cut off at the panel's edge — which is exactly
 * where the interesting half of the journey happens. And it must never eat a
 * click: the owner is already reaching for the product picker.
 *
 * ⚠️ IT CANNOT REPORT FAILURE, so it must not be load-bearing. The attach and the
 * prompt already happened; this is a picture of something that is finished. If
 * the target is missing or the image 404s, the flight is skipped and nothing
 * about the outcome changes.
 */
export default function AdFlightOverlay({ flight, onDone }) {
  const [target, setTarget] = useState(null);

  /**
   * ⚠️ THE TARGET IS MEASURED WHEN THE FLIGHT STARTS, NOT AT MODULE LOAD. The
   * composer's image row has no height until it holds something, and it holds
   * this ad — so measuring late reads the row AFTER the optimistic thumbnail has
   * already expanded it, which is the position the flight should actually end at.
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
