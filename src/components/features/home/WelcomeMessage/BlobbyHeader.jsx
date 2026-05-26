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
const BLOTTIE_DELAY = STEPS.length * GAP + 0.12;
const TINT = "sepia(1) hue-rotate(220deg) saturate(2) brightness(0.75)";

/**
 * @param {Object} props
 * @param {boolean} [props.blottieStatic] — when true, Blottie scales in once
 *   and then holds completely still (no continuous y-float). Smokes/blobs
 *   keep their full animation. Used by the "drafting your ads" loading
 *   surface where Blottie should feel composed while the smokes signal
 *   activity.
 */
export default function BlobbyHeader({ blottieStatic = false }) {
  const blottieAnimate = blottieStatic ? { scale: 1 } : { scale: 1, y: [0, -6, 0] };
  const blottieTransition = blottieStatic
    ? { scale: { type: "spring", stiffness: 200, damping: 8, delay: BLOTTIE_DELAY } }
    : {
        scale: { type: "spring", stiffness: 200, damping: 8, delay: BLOTTIE_DELAY },
        y: {
          duration: 3,
          delay: BLOTTIE_DELAY + 0.5,
          repeat: Infinity,
          ease: "easeInOut",
        },
      };

  return (
    <div className="relative flex flex-col items-center mb-4">
      {/* Blob footsteps — absolute so they don't push content down */}
      <div className="absolute bottom-full left-1/2 -translate-x-1/2 flex flex-col items-center gap-1 pb-2">
        {STEPS.map((step, i) => (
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
