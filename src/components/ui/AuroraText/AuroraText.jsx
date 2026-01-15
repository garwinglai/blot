"use client";

import { useEffect, useRef } from "react";

/**
 * AuroraText - Animated gradient text effect
 * Based on Magic UI pattern
 */
export default function AuroraText({
  children,
  className = "",
  colors = ["#795da5", "#F4A798", "#bba8cF", "#F4A798"], // plum, apricot, grape, apricot
  speed = 1,
}) {
  const textRef = useRef(null);

  useEffect(() => {
    if (!textRef.current) return;

    // Set CSS variables for the animation
    textRef.current.style.setProperty("--aurora-speed", `${3 / speed}s`);
    textRef.current.style.setProperty("--aurora-color-1", colors[0]);
    textRef.current.style.setProperty("--aurora-color-2", colors[1]);
    textRef.current.style.setProperty("--aurora-color-3", colors[2]);
    textRef.current.style.setProperty("--aurora-color-4", colors[3] || colors[1]);
  }, [colors, speed]);

  return (
    <span
      ref={textRef}
      className={`aurora-text ${className}`}
      style={{
        background: `linear-gradient(
          135deg,
          var(--aurora-color-1, ${colors[0]}) 0%,
          var(--aurora-color-2, ${colors[1]}) 25%,
          var(--aurora-color-3, ${colors[2]}) 50%,
          var(--aurora-color-4, ${colors[3] || colors[1]}) 75%,
          var(--aurora-color-1, ${colors[0]}) 100%
        )`,
        backgroundSize: "300% 300%",
        backgroundClip: "text",
        WebkitBackgroundClip: "text",
        WebkitTextFillColor: "transparent",
        animation: `aurora-shift var(--aurora-speed, ${3 / speed}s) ease-in-out infinite`,
      }}
    >
      {children}
    </span>
  );
}
