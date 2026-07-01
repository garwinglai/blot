"use client";

import { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import { motion } from "framer-motion";

// Short label per step, keyed by the step `id` from HOW_IT_WORKS_V2 so the
// rail never drifts out of sync with the content order.
const LABELS = {
  brand: "Learn",
  research: "Research",
  create: "Create",
  plan: "Launch",
  analyze: "Monitor",
};

const TRACK = 220; // px height of the vertical rail

/**
 * Scroll-driven step rail pinned to the right edge of the viewport while the
 * "How it works" section is on screen. A plum anchor travels down the track
 * as the user scrolls, lighting each step node as it becomes the one centered
 * in the viewport. The five nodes signal the total at a glance, and double as
 * a jump nav — click a node to smooth-scroll to that step. Rendered through a
 * portal so it pins to the viewport, never a transformed ancestor. Desktop
 * only; hidden under lg.
 */
export default function StepProgress({ ids = [] }) {
  const [active, setActive] = useState(0);
  const [visible, setVisible] = useState(false);
  // Portal target only exists after mount — guards SSR and lets the rail
  // escape any transformed ancestor so it pins to the viewport's right edge.
  const [mounted, setMounted] = useState(false);
  const count = ids.length;

  useEffect(() => setMounted(true), []);

  // Which step is centered → active. A thin center band (10% of viewport)
  // means exactly one step claims "active" as it crosses the middle.
  useEffect(() => {
    const steps = Array.from(document.querySelectorAll("[data-hiw-step]"));
    if (!steps.length) return;
    const obs = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => {
          if (e.isIntersecting) {
            const idx = Number(e.target.getAttribute("data-hiw-step"));
            if (!Number.isNaN(idx)) setActive(idx);
          }
        });
      },
      { rootMargin: "-45% 0px -45% 0px", threshold: 0 }
    );
    steps.forEach((s) => obs.observe(s));
    return () => obs.disconnect();
  }, [count]);

  // Only show the rail while the section itself is in view.
  useEffect(() => {
    const section = document.querySelector("[data-hiw-section]");
    if (!section) return;
    const obs = new IntersectionObserver(
      ([e]) => setVisible(e.isIntersecting),
      { rootMargin: "-12% 0px -12% 0px", threshold: 0 }
    );
    obs.observe(section);
    return () => obs.disconnect();
  }, []);

  if (count < 2 || !mounted) return null;

  const gap = TRACK / (count - 1);
  const anchorY = active * gap;

  const jump = (i) => {
    const el = document.querySelector(`[data-hiw-step="${i}"]`);
    el?.scrollIntoView({ behavior: "smooth", block: "center" });
  };

  return createPortal(
    <div
      className={`pointer-events-none fixed left-7 top-1/2 z-30 hidden -translate-y-1/2 flex-col items-center lg:flex transition-opacity duration-500 ${
        visible ? "opacity-100" : "opacity-0"
      }`}
    >
      <div className="relative" style={{ height: TRACK }}>
        {/* Base track */}
        <div className="absolute left-1/2 top-0 h-full w-px -translate-x-1/2 bg-slate/15" />

        {/* Filled portion grows to the active node */}
        <motion.div
          className="absolute left-1/2 top-0 w-px -translate-x-1/2 bg-plum/60"
          animate={{ height: anchorY }}
          transition={{ type: "spring", stiffness: 130, damping: 22 }}
        />

        {/* Step nodes + labels */}
        {ids.map((id, i) => {
          const done = i <= active;
          const isActive = i === active;
          return (
            <button
              key={id}
              onClick={() => jump(i)}
              aria-label={`Go to step ${i + 1}: ${LABELS[id] || ""}`}
              className="group pointer-events-auto absolute left-1/2 -translate-x-1/2 -translate-y-1/2"
              style={{ top: i * gap }}
            >
              {/* Label, to the right of the rail */}
              <span
                className={`absolute left-full top-1/2 ml-3 -translate-y-1/2 whitespace-nowrap text-[11px] font-medium transition-all duration-300 ${
                  isActive
                    ? "text-ink opacity-100"
                    : "text-slate opacity-0 group-hover:opacity-100"
                }`}
              >
                {LABELS[id] || `Step ${i + 1}`}
              </span>

              {/* Node dot */}
              <span
                className={`block h-2 w-2 rounded-full border transition-colors duration-300 ${
                  done ? "border-plum/70 bg-plum/30" : "border-slate/30 bg-paper"
                }`}
              />
            </button>
          );
        })}

        {/* Traveling anchor — slides between nodes as you scroll */}
        <motion.div
          className="absolute left-1/2 -translate-x-1/2 -translate-y-1/2"
          animate={{ top: anchorY }}
          transition={{ type: "spring", stiffness: 130, damping: 22 }}
        >
          <span className="block h-3 w-3 rounded-full bg-plum shadow-[0_0_0_4px_rgba(126,87,194,0.18)]" />
        </motion.div>
      </div>
    </div>,
    document.body
  );
}
