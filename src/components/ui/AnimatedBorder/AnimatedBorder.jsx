"use client";

import { BORDER_EDGES } from "./constants";

/**
 * Animated shimmer border effect
 * Used for buttons, cards, and tiles that need attention
 *
 * @param {string} borderColor - Tailwind color class for static border (default: "border-grape/40")
 * @param {string} shimmerColor - Tailwind bg class for shimmer (default: "bg-apricot")
 * @param {string} rounded - Tailwind rounded class (default: "rounded-md")
 * @param {string} className - Additional classes for the container
 */
export default function AnimatedBorder({
  borderColor = "border-grape/40",
  shimmerColor = "bg-apricot",
  rounded = "rounded-md",
  borderWidth = "px",
  className = ""
}) {
  return (
    <div className={`absolute inset-0 ${rounded} overflow-hidden pointer-events-none ${className}`}>
      {/* Static border */}
      <div className={`absolute inset-0 border ${borderColor} ${rounded}`} />

      {/* Animated shimmer edges */}
      {BORDER_EDGES.map((edge, i) => {
        const pos = borderWidth === "px"
          ? edge.position
          : edge.position.replace(/[hw]-px/, (m) => `${m[0]}-${borderWidth}`);
        return (
          <div key={i} className={`absolute ${pos} bg-grape/40 overflow-hidden`}>
            <div
              className={`absolute inset-0 ${shimmerColor} ${edge.animation}`}
              style={{ animationDelay: `${edge.delay}s`, animationDuration: `${edge.duration}s` }}
            />
          </div>
        );
      })}
    </div>
  );
}
