"use client";

import { motion } from "motion/react";

export default function ThinkingIndicator() {
  return (
    <div className="py-3">
      <motion.div
        className="h-0.5 w-16 rounded-full"
        animate={{
          background: [
            "linear-gradient(90deg, #795da5 0%, #bba8cF 100%)",
            "linear-gradient(90deg, #bba8cF 0%, #795da5 100%)",
          ],
          opacity: [0.5, 1, 0.5],
          scaleX: [1, 1.15, 1],
        }}
        transition={{
          duration: 2.5,
          repeat: Infinity,
          ease: "easeInOut",
        }}
        style={{ transformOrigin: "left" }}
      />
    </div>
  );
}
