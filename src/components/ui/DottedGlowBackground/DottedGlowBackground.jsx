"use client";

import { useEffect, useRef, useCallback } from "react";

/**
 * DottedGlowBackground - Animated dotted background with glow effect
 * Based on Aceternity UI pattern
 */
export default function DottedGlowBackground({
  className = "",
  gap = 12,
  radius = 2,
  color = "rgba(0, 0, 0, 0.5)",
  glowColor = "rgba(147, 51, 234, 0.6)", // grape-ish color
  opacity = 0.6,
  backgroundOpacity = 0,
  speedMin = 0.4,
  speedMax = 1.3,
  speedScale = 1,
}) {
  const canvasRef = useRef(null);
  const dotsRef = useRef([]);
  const animationRef = useRef(null);

  const initDots = useCallback((canvas) => {
    const cols = Math.ceil(canvas.width / gap);
    const rows = Math.ceil(canvas.height / gap);
    const dots = [];

    for (let i = 0; i < cols; i++) {
      for (let j = 0; j < rows; j++) {
        dots.push({
          x: i * gap + gap / 2,
          y: j * gap + gap / 2,
          phase: Math.random() * Math.PI * 2,
          speed: (speedMin + Math.random() * (speedMax - speedMin)) * speedScale,
        });
      }
    }
    return dots;
  }, [gap, speedMin, speedMax, speedScale]);

  const draw = useCallback((ctx, dots, time) => {
    const canvas = ctx.canvas;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Optional background
    if (backgroundOpacity > 0) {
      const gradient = ctx.createRadialGradient(
        canvas.width / 2, canvas.height / 2, 0,
        canvas.width / 2, canvas.height / 2, Math.max(canvas.width, canvas.height) / 2
      );
      gradient.addColorStop(0, `rgba(147, 51, 234, ${backgroundOpacity * 0.1})`);
      gradient.addColorStop(1, "transparent");
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }

    dots.forEach((dot) => {
      // Pulsing alpha based on phase
      const pulse = (Math.sin(time * dot.speed + dot.phase) + 1) / 2;
      const alpha = 0.2 + pulse * 0.8;
      const currentRadius = radius * (0.8 + pulse * 0.4);

      // Draw dot
      ctx.beginPath();
      ctx.arc(dot.x, dot.y, currentRadius, 0, Math.PI * 2);

      // Apply glow on bright dots
      if (pulse > 0.6) {
        ctx.shadowColor = glowColor;
        ctx.shadowBlur = 8 * pulse;
      } else {
        ctx.shadowColor = "transparent";
        ctx.shadowBlur = 0;
      }

      // Parse color and apply alpha
      ctx.fillStyle = color.replace(/[\d.]+\)$/, `${alpha})`);
      ctx.fill();
    });
  }, [radius, color, glowColor, backgroundOpacity]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext("2d");
    const dpr = window.devicePixelRatio || 1;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      canvas.width = rect.width * dpr;
      canvas.height = rect.height * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      dotsRef.current = initDots({ width: rect.width, height: rect.height });
    };

    resize();
    window.addEventListener("resize", resize);

    let startTime = performance.now();
    const animate = (currentTime) => {
      const elapsed = (currentTime - startTime) / 1000;
      draw(ctx, dotsRef.current, elapsed);
      animationRef.current = requestAnimationFrame(animate);
    };

    animationRef.current = requestAnimationFrame(animate);

    return () => {
      window.removeEventListener("resize", resize);
      if (animationRef.current) {
        cancelAnimationFrame(animationRef.current);
      }
    };
  }, [initDots, draw]);

  return (
    <canvas
      ref={canvasRef}
      className={`absolute inset-0 w-full h-full ${className}`}
      style={{ opacity }}
    />
  );
}
