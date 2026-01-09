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
    dedupingInterval: 60000,
  });

  const saveTimeoutRef = useRef(null);
  const localChangesRef = useRef(null);

  // Auto-save function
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

      mutate(data, false);
      setLocalChanges(null);
      localChangesRef.current = null;
      setSaveStatus("saved");
    } catch (err) {
      console.error("Failed to save brand kit:", err);
      setSaveStatus("error");
    }
  }, [mutate]);

  // Auto-save effect
  useEffect(() => {
    if (!localChanges) return;

    localChangesRef.current = localChanges;

    if (saveTimeoutRef.current) {
      clearTimeout(saveTimeoutRef.current);
    }

    saveTimeoutRef.current = setTimeout(() => {
      autoSave();
    }, 800);

    return () => {
      if (saveTimeoutRef.current) {
        clearTimeout(saveTimeoutRef.current);
      }
    };
  }, [localChanges, autoSave]);

  // === Business Context ===
  const updateBusiness = useCallback((business) => {
    mutate((prev) => ({ ...prev, business }), false);
    setLocalChanges((prev) => ({ ...prev, business }));
  }, [mutate]);

  // === Visual Identity ===
  const updateColors = useCallback((colors) => {
    mutate((prev) => ({ ...prev, brand_colors: colors }), false);
    setLocalChanges((prev) => ({ ...prev, brand_colors: colors }));
  }, [mutate]);

  const updateTypography = useCallback((styles) => {
    mutate((prev) => ({ ...prev, typography_styles: styles }), false);
    setLocalChanges((prev) => ({ ...prev, typography_styles: styles }));
  }, [mutate]);

  const updateVisualStyleTags = useCallback((tags) => {
    mutate((prev) => ({ ...prev, visual_style_tags: tags }), false);
    setLocalChanges((prev) => ({ ...prev, visual_style_tags: tags }));
  }, [mutate]);

  // === Voice ===
  const updateVoice = useCallback((voice) => {
    mutate((prev) => ({ ...prev, brand_voice: voice }), false);
    setLocalChanges((prev) => ({ ...prev, brand_voice: voice }));
  }, [mutate]);

  // === Messaging ===
  const updateTagline = useCallback((tagline) => {
    mutate((prev) => ({ ...prev, tagline }), false);
    setLocalChanges((prev) => ({ ...prev, tagline }));
  }, [mutate]);

  const updateValueProps = useCallback((valueProps) => {
    mutate((prev) => ({ ...prev, value_props: valueProps }), false);
    setLocalChanges((prev) => ({ ...prev, value_props: valueProps }));
  }, [mutate]);

  const updateWordsToAvoid = useCallback((words) => {
    mutate((prev) => ({ ...prev, words_to_avoid: words }), false);
    setLocalChanges((prev) => ({ ...prev, words_to_avoid: words }));
  }, [mutate]);

  return {
    // State
    brandKit,
    loading: isLoading,
    saveStatus,
    error: error?.message || null,

    // Data shortcuts - Business
    business: brandKit?.business || {},

    // Data shortcuts - Visual
    colors: brandKit?.brand_colors || [],
    typography: brandKit?.typography_styles || [],
    visualStyleTags: brandKit?.visual_style_tags || [],

    // Data shortcuts - Voice
    voice: brandKit?.brand_voice || [],

    // Data shortcuts - Messaging
    tagline: brandKit?.tagline || "",
    valueProps: brandKit?.value_props || [],
    wordsToAvoid: brandKit?.words_to_avoid || [],

    // Actions - Business
    updateBusiness,

    // Actions - Visual
    updateColors,
    updateTypography,
    updateVisualStyleTags,

    // Actions - Voice
    updateVoice,

    // Actions - Messaging
    updateTagline,
    updateValueProps,
    updateWordsToAvoid,

    // Utilities
    refetch: mutate,
  };
}
