"use client";

import { useEffect } from "react";

/**
 * Hook to detect clicks outside a referenced element
 * @param {React.RefObject} ref - Reference to the element to monitor
 * @param {Function} callback - Function to call when click outside is detected
 * @param {boolean} enabled - Whether the hook is active (default: true)
 */
export function useClickOutside(ref, callback, enabled = true) {
  useEffect(() => {
    if (!enabled) return;

    const handleClickOutside = (event) => {
      if (ref.current && !ref.current.contains(event.target)) {
        callback();
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [ref, callback, enabled]);
}
