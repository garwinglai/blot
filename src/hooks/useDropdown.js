"use client";

import { useState, useRef, useCallback } from "react";
import { useClickOutside } from "./useClickOutside";

/**
 * Hook for dropdown state management with click-outside handling
 * @param {boolean} initialOpen - Initial open state (default: false)
 * @returns {Object} { isOpen, setIsOpen, toggle, close, ref }
 */
export function useDropdown(initialOpen = false) {
  const [isOpen, setIsOpen] = useState(initialOpen);
  const ref = useRef(null);

  const close = useCallback(() => setIsOpen(false), []);
  const toggle = useCallback(() => setIsOpen((prev) => !prev), []);

  useClickOutside(ref, close, isOpen);

  return { isOpen, setIsOpen, toggle, close, ref };
}
