"use client";

import { useState, useEffect, useCallback, useRef } from "react";

export function useBrandKit() {
  const [brandKit, setBrandKit] = useState(null);
  const [localChanges, setLocalChanges] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  // Track the original data to detect changes
  const originalDataRef = useRef(null);

  // Fetch brand kit on mount
  useEffect(() => {
    fetchBrandKit();
  }, []);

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

  // Save all changes
  const save = useCallback(async () => {
    if (!localChanges) return;

    try {
      setSaving(true);
      setError(null);

      const response = await fetch("/api/brand-kit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(localChanges),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Failed to save brand kit");
      }

      setBrandKit(data);
      setLocalChanges(null);
      originalDataRef.current = data;
    } catch (err) {
      console.error("Failed to save brand kit:", err);
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }, [localChanges]);

  // Update colors (local only)
  const updateColors = useCallback((colors) => {
    setBrandKit((prev) => ({ ...prev, brand_colors: colors }));
    setLocalChanges((prev) => ({ ...prev, brand_colors: colors }));
  }, []);

  // Update typography (local only)
  const updateTypography = useCallback((styles) => {
    setBrandKit((prev) => ({ ...prev, typography_styles: styles }));
    setLocalChanges((prev) => ({ ...prev, typography_styles: styles }));
  }, []);

  // Update voice (local only)
  const updateVoice = useCallback((voice) => {
    setBrandKit((prev) => ({ ...prev, brand_voice: voice }));
    setLocalChanges((prev) => ({ ...prev, brand_voice: voice }));
  }, []);

  // Discard changes and revert to original
  const discard = useCallback(() => {
    if (originalDataRef.current) {
      setBrandKit(originalDataRef.current);
      setLocalChanges(null);
    }
  }, []);

  // Check if there are unsaved changes
  const hasChanges = localChanges !== null;

  return {
    // State
    brandKit,
    loading,
    saving,
    error,
    hasChanges,

    // Data shortcuts
    colors: brandKit?.brand_colors || [],
    typography: brandKit?.typography_styles || [],
    voice: brandKit?.brand_voice || [],

    // Actions
    updateColors,
    updateTypography,
    updateVoice,
    save,
    discard,
    refetch: fetchBrandKit,
  };
}
