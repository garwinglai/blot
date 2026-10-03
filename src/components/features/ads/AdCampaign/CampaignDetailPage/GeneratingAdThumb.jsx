"use client";

import { motion, useReducedMotion } from "motion/react";
import { CheckIcon } from "@heroicons/react/16/solid";

/**
 * The square at the start of a checklist row: the ad's own picture once it lands, a soft
 * working tile until then.
 *
 * The picture is the point. The list fills with the real ads as they are made, so the owner
 * watches their campaign appear rather than a column of spinners, and the pop as one lands
 * is the event of it landing, not decoration. A finished ad with no picture yet (a video
 * still processing, an asset row not fetched) keeps the tile and gets the tick.
 */
export default function GeneratingAdThumb({ done, url = null }) {
  const reduceMotion = useReducedMotion();
  return (
    <span className="relative h-9 w-9 shrink-0" aria-hidden="true">
      <span className="absolute inset-0 overflow-hidden rounded-lg bg-plum/[0.08]">
        {done && url ? (
          <motion.img
            key={url}
            src={url}
            alt=""
            initial={reduceMotion ? false : { opacity: 0, scale: 0.85 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ type: "spring", stiffness: 320, damping: 22 }}
            className="h-full w-full object-cover"
          />
        ) : !done && (
          <span className="absolute inset-0 grid place-items-center">
            <span className="h-3.5 w-3.5 rounded-full border-2 border-plum/25 border-t-plum animate-spin motion-reduce:animate-none" />
          </span>
        )}
      </span>
      {done && (
        <span className="absolute -bottom-1 -right-1 grid h-4 w-4 place-items-center rounded-full bg-plum ring-2 ring-raised">
          <CheckIcon className="h-2.5 w-2.5 text-on-plum" />
        </span>
      )}
    </span>
  );
}
