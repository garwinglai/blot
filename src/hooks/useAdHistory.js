"use client";

import { useState, useCallback } from "react";

/**
 * Hook for managing undo/redo history
 * Foundation for future undo/redo implementation
 */
export function useAdHistory(maxHistorySize = 50) {
  const [undoStack, setUndoStack] = useState([]);
  const [redoStack, setRedoStack] = useState([]);

  /**
   * Record an action to the history
   */
  const recordAction = useCallback(
    (action) => {
      setUndoStack((prev) => {
        const newStack = [...prev, action];
        // Limit stack size
        if (newStack.length > maxHistorySize) {
          return newStack.slice(-maxHistorySize);
        }
        return newStack;
      });
      // Clear redo stack when new action is recorded
      setRedoStack([]);
    },
    [maxHistorySize]
  );

  /**
   * Undo the last action
   */
  const undo = useCallback(() => {
    if (undoStack.length === 0) return null;

    const lastAction = undoStack[undoStack.length - 1];
    setUndoStack((prev) => prev.slice(0, -1));
    setRedoStack((prev) => [...prev, lastAction]);

    return lastAction;
  }, [undoStack]);

  /**
   * Redo the last undone action
   */
  const redo = useCallback(() => {
    if (redoStack.length === 0) return null;

    const lastAction = redoStack[redoStack.length - 1];
    setRedoStack((prev) => prev.slice(0, -1));
    setUndoStack((prev) => [...prev, lastAction]);

    return lastAction;
  }, [redoStack]);

  /**
   * Clear all history
   */
  const clearHistory = useCallback(() => {
    setUndoStack([]);
    setRedoStack([]);
  }, []);

  return {
    undoStack,
    redoStack,
    canUndo: undoStack.length > 0,
    canRedo: redoStack.length > 0,
    recordAction,
    undo,
    redo,
    clearHistory,
  };
}
