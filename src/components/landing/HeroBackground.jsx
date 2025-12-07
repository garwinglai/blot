"use client";

import { useRef, useState, useEffect } from "react";

/**
 * HeroBackground - Background for the landing page hero section
 * Gradient dynamically sized so it reaches paper at the container edges
 */
export default function HeroBackground() {
  const containerRef = useRef(null);
  const [gradientRadius, setGradientRadius] = useState(640);

  useEffect(() => {
    const updateSizes = () => {
      if (containerRef.current) {
        const containerWidth = containerRef.current.offsetWidth;
        setGradientRadius(containerWidth * 0.55);
      }
    };

    updateSizes();
    window.addEventListener("resize", updateSizes);
    return () => window.removeEventListener("resize", updateSizes);
  }, []);

  return (
    <div className="absolute inset-0 pointer-events-none">
      {/* Hidden element to measure max-w-7xl container width */}
      <div ref={containerRef} className="absolute inset-x-6 top-0 max-w-7xl mx-auto" />

      {/* Main gradient background */}
      <div
        className="absolute inset-0"
        style={{
          background: `radial-gradient(circle ${gradientRadius}px at 50% 100%, var(--color-grape) 0%, var(--color-apricot) 40%, var(--color-paper) 85%)`,
        }}
      />
    </div>
  );
}
