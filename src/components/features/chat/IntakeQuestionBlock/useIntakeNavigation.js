import { useEffect, useCallback } from "react";

/**
 * Keyboard navigation for intake question cards.
 * Up/Down: move between options
 * Left/Right: move between questions
 * Enter: select focused option
 * Esc: cancel intake
 */
export default function useIntakeNavigation({
  optionCount,
  focusedIndex,
  setFocusedIndex,
  onSelect,
  onCancel,
  disabled,
  onNext,
  onPrev,
}) {
  const handleKeyDown = useCallback(
    (e) => {
      if (disabled) return;
      // Don't capture when an input element is focused (for "type your own" field)
      const tag = document.activeElement?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") {
        if (e.key === "Escape") {
          document.activeElement.blur();
          e.preventDefault();
        }
        return;
      }

      switch (e.key) {
        case "ArrowUp":
          e.preventDefault();
          setFocusedIndex((i) => (i <= 0 ? optionCount - 1 : i - 1));
          break;
        case "ArrowDown":
          e.preventDefault();
          setFocusedIndex((i) => (i >= optionCount - 1 ? 0 : i + 1));
          break;
        case "ArrowLeft":
          e.preventDefault();
          onPrev?.();
          break;
        case "ArrowRight":
          e.preventDefault();
          onNext?.();
          break;
        case "Enter":
          e.preventDefault();
          if (focusedIndex >= 0 && focusedIndex < optionCount) {
            onSelect(focusedIndex);
          }
          break;
        case "Escape":
          e.preventDefault();
          onCancel();
          break;
      }
    },
    [optionCount, focusedIndex, setFocusedIndex, onSelect, onCancel, disabled, onNext, onPrev]
  );

  useEffect(() => {
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [handleKeyDown]);
}
