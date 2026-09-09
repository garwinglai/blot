"use client";

import { motion } from "motion/react";

/**
 * One falling piece. The motion lives on the wrapper and the artwork inside it
 * is static, so the mark's two theme variants can swap with `dark:` without
 * either of them needing its own animation.
 */
export default function ConfettiPiece({ piece: p }) {
  const timing = { duration: p.duration, delay: p.delay, ease: "linear" };

  return (
    <motion.div
      className="absolute top-0"
      style={{ left: `${p.left}%`, width: p.size, height: p.size }}
      initial={{ y: "-15vh", x: 0, rotate: p.tilt, opacity: 0 }}
      animate={{
        y: "115vh",
        x: p.drift,
        rotate: p.tilt + p.spin,
        opacity: [0, p.peak, p.peak, 0],
      }}
      transition={{ ...timing, opacity: { ...timing, times: [0, 0.08, 0.75, 1] } }}
    >
      {p.isMark ? (
        <>
          <img src="/logo/primary.svg" alt="" className="w-full h-full dark:hidden" />
          <img src="/logo/primary_white.svg" alt="" className="hidden w-full h-full dark:block" />
        </>
      ) : (
        <span
          className="block w-full h-full"
          style={{
            backgroundColor: p.color,
            maskImage: `url(${p.blob})`,
            WebkitMaskImage: `url(${p.blob})`,
            maskSize: "contain",
            WebkitMaskSize: "contain",
            maskRepeat: "no-repeat",
            WebkitMaskRepeat: "no-repeat",
          }}
        />
      )}
    </motion.div>
  );
}
