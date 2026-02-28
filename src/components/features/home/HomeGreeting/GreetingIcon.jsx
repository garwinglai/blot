"use client";

import { motion } from "motion/react";

const iconSize = { compact: "w-6 h-6", full: "w-8 h-8" };

function SunIcon({ className }) {
  return (
    <motion.svg
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      animate={{ rotate: [0, 15, -15, 0] }}
      transition={{ duration: 4, repeat: Infinity, ease: "easeInOut" }}
    >
      <circle cx="12" cy="12" r="5" fill="var(--color-apricot)" />
      {[0, 45, 90, 135, 180, 225, 270, 315].map((angle) => (
        <motion.line
          key={angle}
          x1="12"
          y1="2"
          x2="12"
          y2="4.5"
          stroke="var(--color-apricot)"
          strokeWidth="1.5"
          strokeLinecap="round"
          transform={`rotate(${angle} 12 12)`}
          animate={{ opacity: [0.4, 1, 0.4] }}
          transition={{ duration: 2, repeat: Infinity, delay: angle / 360 }}
        />
      ))}
    </motion.svg>
  );
}

function CloudSunIcon({ className }) {
  return (
    <motion.svg
      viewBox="0 0 28 24"
      fill="none"
      className={className}
      animate={{ y: [0, -2, 0] }}
      transition={{ duration: 3, repeat: Infinity, ease: "easeInOut" }}
    >
      {/* Sun peeking from behind */}
      <circle cx="20" cy="8" r="4.5" fill="var(--color-apricot)" opacity="0.8" />
      {/* Cloud body */}
      <path
        d="M7 20a5 5 0 0 1-.3-10 6.5 6.5 0 0 1 12.6 0A5 5 0 0 1 19 20H7z"
        fill="var(--color-grape)"
      />
    </motion.svg>
  );
}

function MoonIcon({ className }) {
  return (
    <motion.svg
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      animate={{ rotate: [0, -8, 0, 8, 0] }}
      transition={{ duration: 5, repeat: Infinity, ease: "easeInOut" }}
    >
      <path
        d="M21 12.79A9 9 0 1 1 11.21 3a7 7 0 0 0 9.79 9.79z"
        fill="var(--color-grape)"
      />
      <motion.circle
        cx="18"
        cy="5"
        r="1"
        fill="var(--color-apricot)"
        animate={{ opacity: [0.3, 1, 0.3] }}
        transition={{ duration: 2, repeat: Infinity }}
      />
    </motion.svg>
  );
}

function StarsIcon({ className }) {
  return (
    <motion.svg viewBox="0 0 24 24" fill="none" className={className}>
      <motion.path
        d="M12 2l1.5 4.5L18 8l-4.5 1.5L12 14l-1.5-4.5L6 8l4.5-1.5L12 2z"
        fill="var(--color-plum)"
        animate={{ scale: [1, 1.15, 1], opacity: [0.8, 1, 0.8] }}
        transition={{ duration: 2, repeat: Infinity, ease: "easeInOut" }}
      />
      <motion.path
        d="M19 14l.75 2.25L22 17l-2.25.75L19 20l-.75-2.25L16 17l2.25-.75L19 14z"
        fill="var(--color-apricot)"
        animate={{ scale: [1, 1.2, 1], opacity: [0.6, 1, 0.6] }}
        transition={{ duration: 2.5, repeat: Infinity, ease: "easeInOut", delay: 0.5 }}
      />
      <motion.path
        d="M5 16l.6 1.8L7.4 18.4l-1.8.6L5 20.8l-.6-1.8L2.6 18.4l1.8-.6L5 16z"
        fill="var(--color-grape)"
        animate={{ scale: [1, 1.1, 1], opacity: [0.7, 1, 0.7] }}
        transition={{ duration: 1.8, repeat: Infinity, ease: "easeInOut", delay: 1 }}
      />
    </motion.svg>
  );
}

function SparklesIcon({ className }) {
  return (
    <motion.svg
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      animate={{ rotate: [0, 5, -5, 0] }}
      transition={{ duration: 3, repeat: Infinity, ease: "easeInOut" }}
    >
      <motion.path
        d="M12 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2 2-6z"
        fill="var(--color-plum)"
        animate={{ scale: [1, 1.1, 1] }}
        transition={{ duration: 2, repeat: Infinity, ease: "easeInOut" }}
      />
      <motion.circle
        cx="19"
        cy="5"
        r="1.5"
        fill="var(--color-apricot)"
        animate={{ scale: [0.8, 1.2, 0.8], opacity: [0.5, 1, 0.5] }}
        transition={{ duration: 1.5, repeat: Infinity, delay: 0.3 }}
      />
      <motion.circle
        cx="5"
        cy="19"
        r="1"
        fill="var(--color-grape)"
        animate={{ scale: [0.8, 1.3, 0.8], opacity: [0.5, 1, 0.5] }}
        transition={{ duration: 1.8, repeat: Infinity, delay: 0.7 }}
      />
    </motion.svg>
  );
}

const ICONS = {
  morning: SunIcon,
  afternoon: CloudSunIcon,
  evening: MoonIcon,
  night: StarsIcon,
  weekend: SparklesIcon,
};

export default function GreetingIcon({ period, compact = false }) {
  const Icon = ICONS[period] || SunIcon;
  const size = compact ? iconSize.compact : iconSize.full;

  return (
    <motion.span
      initial={{ opacity: 0, scale: 0.5 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.4, delay: 0.2, type: "spring" }}
      className="inline-flex shrink-0"
    >
      <Icon className={size} />
    </motion.span>
  );
}
