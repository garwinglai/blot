"use client";

import { motion } from "motion/react";

const BLOBS = [
  { src: "/blobs/Blob_1.svg", x: -18, size: 18 },
  { src: "/blobs/Blob_3.svg", x: 14, size: 22 },
  { src: "/blobs/Blob_5.svg", x: -10, size: 26 },
];

const GAP = 0.12;
const TINT = "sepia(1) hue-rotate(220deg) saturate(2) brightness(0.75)";

/**
 * Animated loading state shown while Blot drafts the campaign plan.
 * Uses the same blob spring animation style as BlobbyHeader.
 */
export default function IntakeDraftingState() {
  return (
    <div className="flex flex-col items-center justify-center py-8 gap-5">
      <div className="flex items-end gap-2">
        {BLOBS.map((blob, i) => (
          <motion.img
            key={i}
            src={blob.src}
            alt=""
            initial={{ scale: 0, opacity: 0 }}
            animate={{ scale: 1, opacity: 0.5, y: [0, -6, 0] }}
            transition={{
              scale: { type: "spring", stiffness: 400, damping: 22, delay: i * GAP },
              opacity: { duration: 0.3, delay: i * GAP },
              y: {
                duration: 1.8 + i * 0.3,
                delay: i * GAP + 0.4,
                repeat: Infinity,
                ease: "easeInOut",
              },
            }}
            className="pointer-events-none"
            style={{ width: blob.size, height: blob.size, filter: TINT }}
          />
        ))}
      </div>

      <motion.p
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, delay: BLOBS.length * GAP + 0.2 }}
        className="text-[13px] text-slate/60 font-medium"
      >
        Drafting your campaign plan...
      </motion.p>
    </div>
  );
}
