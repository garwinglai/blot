"use client";

import { useEffect, useRef, useState } from "react";

/**
 * OrbitingItems3D - 3D orbiting animation around a center element
 * Based on animata.design with smooth requestAnimationFrame animation
 *
 * @param radiusX - Horizontal radius of the ellipse orbit
 * @param radiusY - Vertical radius of the ellipse orbit
 * @param tiltAngle - Angle to tilt the orbital plane (in degrees)
 * @param duration - Time for one complete orbit (in seconds)
 * @param items - Array of React elements to orbit
 * @param centerElement - Element to display in center
 */
export default function OrbitingItems3D({
  radiusX = 160,
  radiusY = 50,
  tiltAngle = 15,
  duration = 20,
  items = [],
  centerElement,
  className = "",
}) {
  return (
    <div className={`relative flex items-center justify-center py-8 ${className}`}>
      <div className="relative flex h-80 w-[500px] items-center justify-center">
        {/* Center element (Blottie) */}
        {centerElement}

        {/* Orbiting items */}
        {items.map((item, index) => (
          <OrbitingItem
            key={index}
            index={index}
            totalItems={items.length}
            radiusX={radiusX}
            radiusY={radiusY}
            tiltAngle={tiltAngle}
            duration={duration}
          >
            {item}
          </OrbitingItem>
        ))}
      </div>
    </div>
  );
}

function OrbitingItem({
  index,
  totalItems,
  radiusX,
  radiusY,
  tiltAngle,
  duration,
  children,
}) {
  const angleStep = 360 / totalItems;
  const initialAngle = index * angleStep;
  const [mounted, setMounted] = useState(false);
  const [angle, setAngle] = useState(initialAngle);
  const animationRef = useRef(null);
  const lastTimeRef = useRef(null);

  // Set mounted after first render to avoid hydration mismatch
  useEffect(() => {
    setMounted(true);
  }, []);

  // Only start animation after component is mounted
  useEffect(() => {
    if (!mounted) return;

    const animate = (currentTime) => {
      if (lastTimeRef.current === null) {
        lastTimeRef.current = currentTime;
      }

      const deltaTime = currentTime - lastTimeRef.current;
      lastTimeRef.current = currentTime;

      // Calculate degrees per millisecond based on duration (in seconds)
      const degreesPerMs = 360 / (duration * 1000);

      setAngle((prevAngle) => (prevAngle + degreesPerMs * deltaTime) % 360);

      animationRef.current = requestAnimationFrame(animate);
    };

    animationRef.current = requestAnimationFrame(animate);

    return () => {
      if (animationRef.current) {
        cancelAnimationFrame(animationRef.current);
      }
    };
  }, [mounted, duration]);

  // Calculate position based on angle
  const tiltRadians = (tiltAngle * Math.PI) / 180;
  const radians = (angle * Math.PI) / 180;

  // Base ellipse position
  const x = radiusX * Math.cos(radians);
  const y = radiusY * Math.sin(radians);

  // Apply 2D rotation matrix to tilt the entire ellipse plane
  // This rotates both X and Y together to create true 3D tilt effect
  const xTilted = x * Math.cos(tiltRadians) - y * Math.sin(tiltRadians);
  const yTilted = x * Math.sin(tiltRadians) + y * Math.cos(tiltRadians);

  // FIXED: Determine front/back based on Y position (sin value)
  // sin > 0 = top of ellipse = behind the center
  // sin < 0 = bottom of ellipse = in front of the center
  const sinValue = Math.sin(radians);

  // Smooth scale based on position in orbit (not binary)
  // Map sinValue (-1 to 1) to scale (1.15 to 0.85)
  const scale = 1 - sinValue * 0.15;

  // Smooth opacity based on position
  // Map sinValue (-1 to 1) to opacity (1.0 to 0.5)
  const opacity = 0.75 - sinValue * 0.25;

  // z-index: use positive values, higher for items in front (sin < 0)
  const zIndex = sinValue < 0 ? 10 : 1;

  // For SSR: calculate initial static values with same rotation matrix
  const initialRadians = (initialAngle * Math.PI) / 180;
  const initialBaseX = radiusX * Math.cos(initialRadians);
  const initialBaseY = radiusY * Math.sin(initialRadians);
  const initialX = initialBaseX * Math.cos(tiltRadians) - initialBaseY * Math.sin(tiltRadians);
  const initialY = initialBaseX * Math.sin(tiltRadians) + initialBaseY * Math.cos(tiltRadians);
  const initialSin = Math.sin(initialRadians);
  const initialScale = 1 - initialSin * 0.15;
  const initialOpacity = 0.75 - initialSin * 0.25;
  const initialZIndex = initialSin < 0 ? 10 : 1;

  // Use static values for SSR, animated values after mount
  // Round values to avoid hydration mismatch from floating point precision
  const round = (n) => Math.round(n * 100) / 100;

  const displayX = round(mounted ? xTilted : initialX);
  const displayY = round(mounted ? yTilted : initialY);
  const displayScale = round(mounted ? scale : initialScale);
  const displayOpacity = round(Math.min(1, Math.max(0.5, mounted ? opacity : initialOpacity)));
  const displayZIndex = mounted ? zIndex : initialZIndex;

  const style = {
    left: `calc(50% + ${displayX}px)`,
    top: `calc(50% + ${displayY}px)`,
    transform: `translate(-50%, -50%) scale(${displayScale})`,
    zIndex: displayZIndex,
    opacity: displayOpacity,
    transition: mounted ? "opacity 0.5s ease, transform 0.5s ease" : "none",
  };

  return (
    <div
      className="absolute flex h-14 w-14 items-center justify-center rounded-full bg-paper/90 shadow-lg backdrop-blur-sm border border-slate/20"
      style={style}
    >
      {children}
    </div>
  );
}
