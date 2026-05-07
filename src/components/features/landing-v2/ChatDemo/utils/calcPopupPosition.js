export function calcPopupPosition(triggerRect, containerRect, dropdownWidth = 192) {
  const leftOffset = triggerRect.left - containerRect.left;
  const containerWidth = containerRect.width;
  const rightEdgeGap = 1;

  if (leftOffset + dropdownWidth > containerWidth - rightEdgeGap) {
    return containerWidth - dropdownWidth - rightEdgeGap;
  }

  return leftOffset;
}
