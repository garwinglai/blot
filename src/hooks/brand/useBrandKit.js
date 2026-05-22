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
    const sentChanges = localChangesRef.current;
    if (!sentChanges) return;

    // Snapshot then clear the ref BEFORE the network call. Any update() that
    // fires while the POST is in flight writes to a fresh bucket — so user
    // keystrokes during the round-trip are preserved instead of clobbered.
    localChangesRef.current = null;
    setSaveStatus("saving");

    try {
      const response = await fetch("/api/brand-kit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(sentChanges),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Failed to save brand kit");

      // Don't touch the SWR cache here. The optimistic mutate inside update()
      // already keeps cache in sync with what we sent, and revalidating would
      // briefly revert any keystrokes the user made while the POST was in
      // flight (the server hasn't seen them yet). The next autoSave cycle
      // persists those, and `refetch` is exposed for callers that need to
      // explicitly pick up server-side changes (e.g. after import).

      // Drop only the keys that were just sent AND haven't been touched since.
      // If the user typed during the await, those keys stay pending and the
      // useEffect re-debounces them on the next change.
      setLocalChanges((current) => {
        if (!current) return null;
        const remaining = { ...current };
        for (const key of Object.keys(sentChanges)) {
          if (remaining[key] === sentChanges[key]) delete remaining[key];
        }
        return Object.keys(remaining).length === 0 ? null : remaining;
      });
      setSaveStatus("saved");
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("strategist:context-changed"));
      }
    } catch (err) {
      console.error("Failed to save brand kit:", err);
      // Restore unsent changes so a retry picks them up. Newer edits made
      // during the failed POST take precedence over the rolled-back snapshot.
      localChangesRef.current = { ...sentChanges, ...(localChangesRef.current || {}) };
      setSaveStatus("error");
    }
  }, []);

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
    // Phase 8 — angle feedstock for the LLM creative pipeline.
    painPoints: brandKit?.pain_points || [],
    useCases: brandKit?.use_cases || [],
    brandStory: brandKit?.brand_story || "",
    positioningNotes: brandKit?.positioning_notes || "",
    restrictedTopics: brandKit?.restricted_topics || [],
    brandVoiceExamples: brandKit?.brand_voice_examples || [],
    // Actions
    updateBusiness: useCallback((v) => update("business", v), [update]),
    updateColors: useCallback((v) => update("brand_colors", v), [update]),
    updateTypography: useCallback((v) => update("typography_styles", v), [update]),
    updateVoice: useCallback((v) => update("brand_voice", v), [update]),
    updateWordsToAvoid: useCallback((v) => update("words_to_avoid", v), [update]),
    updateTagline: useCallback((v) => update("tagline", v), [update]),
    updateValueProps: useCallback((v) => update("value_props", v), [update]),
    // Phase 8 mutators
    updatePainPoints: useCallback((v) => update("pain_points", v), [update]),
    updateUseCases: useCallback((v) => update("use_cases", v), [update]),
    updateBrandStory: useCallback((v) => update("brand_story", v), [update]),
    updatePositioningNotes: useCallback((v) => update("positioning_notes", v), [update]),
    updateRestrictedTopics: useCallback((v) => update("restricted_topics", v), [update]),
    updateBrandVoiceExamples: useCallback((v) => update("brand_voice_examples", v), [update]),
    refetch: mutate,
  };
}
