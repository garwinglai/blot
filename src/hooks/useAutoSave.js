"use client";

import { useState, useEffect, useCallback, useRef } from "react";

/**
 * Hook for auto-saving with debounce
 * @param {Function} saveFn - Async function to save data
 * @param {number} delay - Debounce delay in ms (default: 800)
 */
export function useAutoSave(saveFn, delay = 800) {
  const [saveStatus, setSaveStatus] = useState("saved"); // "saved" | "saving" | "error"
  const [pendingChanges, setPendingChanges] = useState(null);
  const pendingRef = useRef(null);
  const timeoutRef = useRef(null);

  const performSave = useCallback(async () => {
    const changes = pendingRef.current;
    if (!changes) return;

    setSaveStatus("saving");
    try {
      await saveFn(changes);
      setPendingChanges(null);
      pendingRef.current = null;
      setSaveStatus("saved");
    } catch (err) {
      console.error("Auto-save failed:", err);
      setSaveStatus("error");
    }
  }, [saveFn]);

  // Queue changes for save
  const queueSave = useCallback((changes) => {
    setPendingChanges(changes);
    pendingRef.current = changes;

    if (timeoutRef.current) clearTimeout(timeoutRef.current);
    timeoutRef.current = setTimeout(performSave, delay);
  }, [performSave, delay]);

  // Cleanup
  useEffect(() => {
    return () => {
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
    };
  }, []);

  return { saveStatus, queueSave, pendingChanges };
}
