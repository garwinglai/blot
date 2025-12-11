"use client";

import { useState, useEffect, useCallback, useRef } from "react";

export function useBrandKit() {
  const [brandKit, setBrandKit] = useState(null);
  const [localChanges, setLocalChanges] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saveStatus, setSaveStatus] = useState("saved"); // "saved" | "saving" | "error"
  const [error, setError] = useState(null);

  // Track the original data to detect changes
  const originalDataRef = useRef(null);

  // Debounce timer ref for auto-save
  const saveTimeoutRef = useRef(null);

  // Ref to track latest localChanges for async save
  const localChangesRef = useRef(null);

  // Fetch brand kit on mount
  useEffect(() => {
    fetchBrandKit();
  }, []);

  // Auto-save effect - triggers when localChanges updates
  useEffect(() => {
    if (!localChanges) return;

    // Update ref for async access
    localChangesRef.current = localChanges;

    // Clear existing timeout
    if (saveTimeoutRef.current) {
      clearTimeout(saveTimeoutRef.current);
    }

    // Debounce: wait 800ms after last change before saving
    saveTimeoutRef.current = setTimeout(() => {
      autoSave();
    }, 800);

    return () => {
      if (saveTimeoutRef.current) {
        clearTimeout(saveTimeoutRef.current);
      }
    };
  }, [localChanges]);

  const fetchBrandKit = async () => {
    try {
      setLoading(true);
      setError(null);

      const response = await fetch("/api/brand-kit");
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Failed to fetch brand kit");
      }

      setBrandKit(data);
      setLocalChanges(null);
      originalDataRef.current = data;
    } catch (err) {
      console.error("Failed to fetch brand kit:", err);
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  // Auto-save function (silent, updates status)
  const autoSave = async () => {
    const changesToSave = localChangesRef.current;
    if (!changesToSave) return;

    setSaveStatus("saving");

    try {
      const response = await fetch("/api/brand-kit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(changesToSave),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Failed to save brand kit");
      }

      setBrandKit(data);
      setLocalChanges(null);
      localChangesRef.current = null;
      originalDataRef.current = data;
      setSaveStatus("saved");
    } catch (err) {
      console.error("Failed to save brand kit:", err);
      setSaveStatus("error");
    }
  };

  // Update colors (local only, triggers auto-save via effect)
  const updateColors = useCallback((colors) => {
    setBrandKit((prev) => ({ ...prev, brand_colors: colors }));
    setLocalChanges((prev) => ({ ...prev, brand_colors: colors }));
  }, []);

  // Update typography (local only, triggers auto-save via effect)
  const updateTypography = useCallback((styles) => {
    setBrandKit((prev) => ({ ...prev, typography_styles: styles }));
    setLocalChanges((prev) => ({ ...prev, typography_styles: styles }));
  }, []);

  // Update voice (local only, triggers auto-save via effect)
  const updateVoice = useCallback((voice) => {
    setBrandKit((prev) => ({ ...prev, brand_voice: voice }));
    setLocalChanges((prev) => ({ ...prev, brand_voice: voice }));
  }, []);

  return {
    // State
    brandKit,
    loading,
    saveStatus,
    error,

    // Data shortcuts
    colors: brandKit?.brand_colors || [],
    typography: brandKit?.typography_styles || [],
    voice: brandKit?.brand_voice || [],

    // Actions
    updateColors,
    updateTypography,
    updateVoice,
    refetch: fetchBrandKit,
  };
}
