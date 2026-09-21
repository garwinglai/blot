"use client";

import Image from "next/image";
import { motion } from "motion/react";

const STEPS = [
  { src: "/blobs/Blob_1.svg", x: 16, size: 20 },
  { src: "/blobs/Blob_3.svg", x: -14, size: 24 },
  { src: "/blobs/Blob_5.svg", x: 12, size: 28 },
  { src: "/blobs/Blob_2.svg", x: -16, size: 32 },
  { src: "/blobs/Blob_4.svg", x: 8, size: 36 },
];

const GAP = 0.09;
const TINT = "sepia(1) hue-rotate(220deg) saturate(2) brightness(0.75)";

// Layout height of a given trail. The trail is absolutely positioned so it
// contributes nothing to layout, which means a vertically centred parent
// centres Blottie ALONE and hangs the trail off the top of the pane, where it
// gets clipped. Measured off the rendered steps: blob heights + gap-1 between
// them + pb-2.
const trailHeight = (steps) =>
  steps.reduce((h, s) => h + s.size, 0) + 4 * (steps.length - 1) + 8;

/**
 * @param {Object} props
 * @param {boolean} [props.blottieStatic] — when true, Blottie scales in once
 *   and then holds completely still (no continuous y-float). Smokes/blobs
 *   keep their full animation. Used by the "drafting your ads" loading
 *   surface where Blottie should feel composed while the smokes signal
 *   activity.
 * @param {boolean} [props.reserveTrailSpace] — reserve layout height for the
 *   footstep trail above Blottie. ⚠️ ON BY DEFAULT, AND IT WAS THE WRONG WAY
 *   ROUND. Every caller centres this header in a full-height pane, so every one
 *   of them was clipping the top of the trail — the empty ad pane, the hero
 *   state, the commit pane and the "Drafting your ads" loader alike. A prop
 *   that four out of four callers need is a default, not an opt-in. Turn it off
 *   for a caller that sits Blottie inline beside content, where there is no
 *   trail hanging above anything.
 * @param {number} [props.trailSteps] — how many blobs to trail. Takes the last
 *   N, i.e. the largest ones nearest Blottie, so a shortened trail still reads
 *   as coming off the character rather than floating detached above it.
 * @param {string} [props.className] — replaces the default bottom margin, for
 *   callers that sit Blottie beside content instead of above it. Passing an
 *   `mb-*` alongside the default would be a coin flip on CSS order, so this
 *   swaps it rather than appending to it.
 */
export default function BlobbyHeader({
  blottieStatic = false,
  reserveTrailSpace = true,
  trailSteps = STEPS.length,
  className = "mb-4",
}) {
  const steps = STEPS.slice(-trailSteps);
  // Blottie lands just after the last blob pops in, so the delay tracks the
  // rendered count instead of the full five.
  const blottieDelay = steps.length * GAP + 0.12;
  const blottieAnimate = blottieStatic ? { scale: 1 } : { scale: 1, y: [0, -6, 0] };
  const blottieTransition = blottieStatic
    ? { scale: { type: "spring", stiffness: 200, damping: 8, delay: blottieDelay } }
    : {
        scale: { type: "spring", stiffness: 200, damping: 8, delay: blottieDelay },
        y: {
          duration: 3,
          delay: blottieDelay + 0.5,
          repeat: Infinity,
          ease: "easeInOut",
        },
      };

  return (
    <div
      className={`relative flex flex-col items-center ${className}`}
      style={reserveTrailSpace ? { marginTop: trailHeight(steps) } : undefined}
    >
      {/* Blob footsteps — absolute so they don't push content down */}
      <div className="absolute bottom-full left-1/2 -translate-x-1/2 flex flex-col items-center gap-1 pb-2">
        {steps.map((step, i) => (
          <motion.img
            key={i}
            src={step.src}
            alt=""
            initial={{ scale: 0, opacity: 0, x: step.x }}
            animate={{ scale: 1, opacity: 0.35, x: step.x, y: [0, -5, 0] }}
            transition={{
              scale: { type: "spring", stiffness: 400, damping: 22, delay: i * GAP },
              opacity: { duration: 0.3, delay: i * GAP },
              y: {
                duration: 2.5 + i * 0.3,
                delay: i * GAP + 0.5,
                repeat: Infinity,
                ease: "easeInOut",
              },
            }}
            className="pointer-events-none"
            style={{ width: step.size, height: step.size, filter: TINT }}
          />
        ))}
      </div>

      <motion.div initial={{ scale: 0 }} animate={blottieAnimate} transition={blottieTransition}>
        <Image
          src="/blottie/coffee_mug_bean.png"
          alt="Blottie"
          width={72}
          height={72}
        />
      </motion.div>
    </div>
  );
}
