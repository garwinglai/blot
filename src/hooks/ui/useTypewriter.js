"use client";

import { useState, useEffect, useRef, useCallback } from "react";

/**
 * Hook for typewriter text animation
 * @param {Object} options
 * @param {string} options.text - Text to type
 * @param {boolean} options.enabled - Whether to start typing (default: false)
 * @param {number} options.speed - Typing speed in ms (default: 25)
 * @param {function} options.onComplete - Callback when typing completes
 * @returns {Object} { displayText, isTyping, reset }
 */
export function useTypewriter({
  text = "",
  enabled = false,
  speed = 25,
  onComplete,
}) {
  const [displayText, setDisplayText] = useState("");
  const [isTyping, setIsTyping] = useState(false);
  const intervalRef = useRef(null);

  const reset = useCallback(() => {
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
    }
    setDisplayText("");
    setIsTyping(false);
  }, []);

  useEffect(() => {
    if (!enabled || !text) {
      reset();
      return;
    }

    setDisplayText("");
    setIsTyping(true);
    let i = 0;

    intervalRef.current = setInterval(() => {
      if (i < text.length) {
        setDisplayText(text.slice(0, i + 1));
        i++;
      } else {
        clearInterval(intervalRef.current);
        setIsTyping(false);
        onComplete?.();
      }
    }, speed);

    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
      }
    };
  }, [enabled, text, speed, onComplete, reset]);

  return { displayText, isTyping, reset };
}
