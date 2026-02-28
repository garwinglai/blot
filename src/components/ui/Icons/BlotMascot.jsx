"use client";

import { motion } from "motion/react";

/**
 * Animated Blot mascot — simplified body blob + eyes.
 * Body fill cycles through plum → apricot → grape via CSS animation.
 * Subtle "breathing" scale animation via framer motion.
 */
export default function BlotMascot({ className = "w-4 h-4" }) {
  return (
    <motion.svg
      viewBox="0 0 400 400"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      animate={{ scale: [1, 1.1, 1] }}
      transition={{ duration: 2, repeat: Infinity, ease: "easeInOut" }}
      aria-hidden
    >
      {/* Body blob */}
      <path
        className="blot-color-cycle"
        fillRule="evenodd"
        clipRule="evenodd"
        d="M43.5 236.1C54.7 257.4 67.7 278.7 87.9 291.7C107.3 304.1 131.4 306 154.5 307.3C174.7 308.4 193.6 298.3 213.8 298.7C239.3 299.1 263.7 315.5 288.6 309.8C315.4 303.6 344.1 289.8 357.2 265.6C370.2 241.2 351.6 211 356.3 183.8C361.6 152.4 407.8 117.9 386.3 94.5C359.6 65.3 305.5 104.9 269.3 89C247.7 79.6 257.6 35.4 235.2 28.1C213.1 21 195.2 50.3 173.3 57.9C155.3 64.1 134.2 58.5 118.1 68.7C102 78.9 97.8 100.6 84.2 114.1C64.7 133.3 29.6 138.6 20.9 164.5C12.9 188.6 31.7 213.7 43.5 236.1Z"
      />
      {/* Left eye */}
      <circle cx="136.5" cy="184.5" r="42.5" fill="#FAF8F5" />
      {/* Right eye (smile/half-moon) */}
      <path
        d="M308 184.5C313.5 184.5 318.1 180 316.8 174.6C316.3 172.4 315.6 170.3 314.8 168.2C312.6 163.1 309.5 158.4 305.6 154.4C301.6 150.5 296.9 147.4 291.8 145.2C286.6 143.1 281.1 142 275.5 142C269.9 142 264.4 143.1 259.2 145.2C254.1 147.4 249.4 150.5 245.4 154.4C241.5 158.4 238.4 163.1 236.2 168.2C235.4 170.3 234.7 172.4 234.2 174.6C232.9 180 237.5 184.5 243 184.5H275.5H308Z"
        fill="#FAF8F5"
      />
    </motion.svg>
  );
}
