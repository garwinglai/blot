"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import useSWR from "swr";

// Fetcher function for SWR
const fetchBrandKit = async () => {
  const response = await fetch("/api/brand-kit");
  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error || "Failed to fetch brand kit");
  }
  return data;
};

export function useBrandKit() {
  const [localChanges, setLocalChanges] = useState(null);
  const [saveStatus, setSaveStatus] = useState("saved"); // "saved" | "saving" | "error"

  // SWR for data fetching with caching
  const { data: brandKit, error, isLoading, mutate } = useSWR("brand-kit", fetchBrandKit, {
    revalidateOnFocus: false,
    revalidateOnReconnect: false,
    dedupingInterval: 60000, // Don't refetch within 60 seconds
  });

  // Debounce timer ref for auto-save
  const saveTimeoutRef = useRef(null);

  // Ref to track latest localChanges for async save
  const localChangesRef = useRef(null);

  // Auto-save function (silent, updates status)
  const autoSave = useCallback(async () => {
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

      // Update SWR cache with new data
      mutate(data, false);
      setLocalChanges(null);
      localChangesRef.current = null;
      setSaveStatus("saved");
    } catch (err) {
      console.error("Failed to save brand kit:", err);
      setSaveStatus("error");
    }
  }, [mutate]);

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
  }, [localChanges, autoSave]);

  // Update colors (local only, triggers auto-save via effect)
  const updateColors = useCallback((colors) => {
    // Optimistically update SWR cache
    mutate((prev) => ({ ...prev, brand_colors: colors }), false);
    setLocalChanges((prev) => ({ ...prev, brand_colors: colors }));
  }, [mutate]);

  // Update typography (local only, triggers auto-save via effect)
  const updateTypography = useCallback((styles) => {
    // Optimistically update SWR cache
    mutate((prev) => ({ ...prev, typography_styles: styles }), false);
    setLocalChanges((prev) => ({ ...prev, typography_styles: styles }));
  }, [mutate]);

  // Update voice (local only, triggers auto-save via effect)
  const updateVoice = useCallback((voice) => {
    // Optimistically update SWR cache
    mutate((prev) => ({ ...prev, brand_voice: voice }), false);
    setLocalChanges((prev) => ({ ...prev, brand_voice: voice }));
  }, [mutate]);

  return {
    // State
    brandKit,
    loading: isLoading,
    saveStatus,
    error: error?.message || null,

    // Data shortcuts
    colors: brandKit?.brand_colors || [],
    typography: brandKit?.typography_styles || [],
    voice: brandKit?.brand_voice || [],

    // Actions
    updateColors,
    updateTypography,
    updateVoice,
    refetch: mutate,
  };
}
