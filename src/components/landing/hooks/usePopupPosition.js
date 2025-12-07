"use client";

import { useState, useEffect } from "react";

const DEFAULT_DROPDOWN_WIDTH = 192; // w-48 = 12rem = 192px
const DEFAULT_EDGE_GAP = 1; // 1px gap from container edge

/**
 * Calculate popup left position with overflow handling
 */
function calculatePopupPosition(triggerRect, containerRect, dropdownWidth, edgeGap) {
  const leftOffset = triggerRect.left - containerRect.left;
  const containerWidth = containerRect.width;

  // Check if dropdown would overflow right edge
  if (leftOffset + dropdownWidth > containerWidth - edgeGap) {
    // Position so right edge has gap from container right edge
    return containerWidth - dropdownWidth - edgeGap;
  }
  return leftOffset;
}

/**
 * Hook to calculate popup position with overflow handling
 * Positions popup below trigger, adjusting if it would overflow container
 *
 * @param {Object} options
 * @param {React.RefObject} options.triggerRef - Reference to trigger element
 * @param {React.RefObject} options.containerRef - Reference to container element
 * @param {boolean} options.isVisible - Whether popup should be visible
 * @param {number} options.dropdownWidth - Width of dropdown (default: 192)
 * @param {number} options.edgeGap - Gap from container edge (default: 1)
 * @param {any} options.recalcKey - Any value that triggers recalculation when changed
 * @returns {number|null} - Left position in pixels, or null if not calculated
 */
export function usePopupPosition({
  triggerRef,
  containerRef,
  isVisible,
  dropdownWidth = DEFAULT_DROPDOWN_WIDTH,
  edgeGap = DEFAULT_EDGE_GAP,
  recalcKey = null,
}) {
  const [position, setPosition] = useState(null);

  useEffect(() => {
    if (!isVisible) {
      setPosition(null);
      return;
    }

    if (!triggerRef?.current || !containerRef?.current) return;

    const triggerRect = triggerRef.current.getBoundingClientRect();
    const containerRect = containerRef.current.getBoundingClientRect();
    setPosition(calculatePopupPosition(triggerRect, containerRect, dropdownWidth, edgeGap));
  }, [isVisible, triggerRef, containerRef, dropdownWidth, edgeGap, recalcKey]);

  return position;
}

/**
 * Hook variant that uses querySelector instead of ref for trigger
 * Useful when trigger element is dynamically rendered
 *
 * @param {Object} options
 * @param {string} options.triggerSelector - CSS selector for trigger element
 * @param {React.RefObject} options.containerRef - Reference to container element
 * @param {boolean} options.isVisible - Whether popup should be visible
 * @param {number} options.dropdownWidth - Width of dropdown (default: 192)
 * @param {number} options.edgeGap - Gap from container edge (default: 1)
 * @param {any} options.recalcKey - Any value that triggers recalculation when changed
 * @returns {number|null} - Left position in pixels, or null if not calculated
 */
export function usePopupPositionBySelector({
  triggerSelector,
  containerRef,
  isVisible,
  dropdownWidth = DEFAULT_DROPDOWN_WIDTH,
  edgeGap = DEFAULT_EDGE_GAP,
  recalcKey = null,
}) {
  const [position, setPosition] = useState(null);

  useEffect(() => {
    if (!isVisible) {
      setPosition(null);
      return;
    }

    // Use requestAnimationFrame to ensure DOM has updated
    requestAnimationFrame(() => {
      const triggerElement = document.querySelector(triggerSelector);
      if (!triggerElement || !containerRef?.current) return;

      const triggerRect = triggerElement.getBoundingClientRect();
      const containerRect = containerRef.current.getBoundingClientRect();
      setPosition(calculatePopupPosition(triggerRect, containerRect, dropdownWidth, edgeGap));
    });
  }, [isVisible, triggerSelector, containerRef, dropdownWidth, edgeGap, recalcKey]);

  return position;
}
