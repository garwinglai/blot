"use client";

import { useCallback, useRef, useState, useEffect } from "react";
import useSWR from "swr";

const fetchBrandKit = async () => {
  const response = await fetch("/api/brand-kit");
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Failed to fetch brand kit");
  return data;
};

export function useBrandKit() {
  const [localChanges, setLocalChanges] = useState(null);
  const [saveStatus, setSaveStatus] = useState("saved");
  const saveTimeoutRef = useRef(null);
  const localChangesRef = useRef(null);

  const { data: brandKit, error, isLoading, mutate } = useSWR("brand-kit", fetchBrandKit, {
    revalidateOnFocus: false,
    revalidateOnReconnect: false,
    dedupingInterval: 60000,
  });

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
      if (!response.ok) throw new Error(data.error || "Failed to save brand kit");

      mutate(data, false);
      setLocalChanges(null);
      localChangesRef.current = null;
      setSaveStatus("saved");
    } catch (err) {
      console.error("Failed to save brand kit:", err);
      setSaveStatus("error");
    }
  }, [mutate]);

  useEffect(() => {
    if (!localChanges) return;
    localChangesRef.current = localChanges;
    if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);
    saveTimeoutRef.current = setTimeout(autoSave, 800);
    return () => saveTimeoutRef.current && clearTimeout(saveTimeoutRef.current);
  }, [localChanges, autoSave]);

  // Generic update function
  const update = useCallback((key, value) => {
    mutate((prev) => ({ ...prev, [key]: value }), false);
    setLocalChanges((prev) => ({ ...prev, [key]: value }));
  }, [mutate]);

  return {
    brandKit,
    loading: isLoading,
    saveStatus,
    error: error?.message || null,
    // Data shortcuts
    business: brandKit?.business || {},
    colors: brandKit?.brand_colors || [],
    typography: brandKit?.typography_styles || [],
    voice: brandKit?.brand_voice || [],
    wordsToAvoid: brandKit?.words_to_avoid || [],
    tagline: brandKit?.tagline || "",
    valueProps: brandKit?.value_props || [],
    industryBenchmarks: brandKit?.business?.industry_benchmarks || null,
    benchmarksFetchedAt: brandKit?.business?.benchmarks_fetched_at || null,
    // Actions
    updateBusiness: useCallback((v) => update("business", v), [update]),
    updateColors: useCallback((v) => update("brand_colors", v), [update]),
    updateTypography: useCallback((v) => update("typography_styles", v), [update]),
    updateVoice: useCallback((v) => update("brand_voice", v), [update]),
    updateWordsToAvoid: useCallback((v) => update("words_to_avoid", v), [update]),
    updateTagline: useCallback((v) => update("tagline", v), [update]),
    updateValueProps: useCallback((v) => update("value_props", v), [update]),
    refetch: mutate,
  };
}
