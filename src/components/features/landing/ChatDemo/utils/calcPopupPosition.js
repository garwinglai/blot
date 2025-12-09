/**
 * Calculate horizontal position for autocomplete dropdown
 * Ensures dropdown stays within container bounds
 *
 * @param {DOMRect} triggerRect - Bounding rect of the trigger element
 * @param {DOMRect} containerRect - Bounding rect of the container
 * @param {number} dropdownWidth - Width of the dropdown (default: 192)
 * @returns {number} Left position in pixels relative to container
 */
export function calcPopupPosition(triggerRect, containerRect, dropdownWidth = 192) {
  const leftOffset = triggerRect.left - containerRect.left;
  const containerWidth = containerRect.width;
  const rightEdgeGap = 1;

  if (leftOffset + dropdownWidth > containerWidth - rightEdgeGap) {
    return containerWidth - dropdownWidth - rightEdgeGap;
  }

  return leftOffset;
}
