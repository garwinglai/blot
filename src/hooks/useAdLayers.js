"use client";

import useSWR from "swr";
import { useState, useCallback } from "react";

const fetcher = (url) => fetch(url).then((res) => res.json());

/**
 * Hook for managing ad layers
 */
export function useAdLayers(adId) {
  const [isDecomposing, setIsDecomposing] = useState(false);

  const { data, error, isLoading, mutate } = useSWR(
    adId ? `/api/ads/${adId}/layers` : null,
    fetcher
  );

  /**
   * Decompose the ad into layers
   */
  const decompose = useCallback(async () => {
    if (!adId) return null;

    setIsDecomposing(true);
    try {
      const response = await fetch("/api/ads/decompose", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ adId }),
      });

      const result = await response.json();
      if (!response.ok) throw new Error(result.error);

      mutate({ layers: result.layers }, false);
      return result.layers;
    } catch (err) {
      throw err;
    } finally {
      setIsDecomposing(false);
    }
  }, [adId, mutate]);

  /**
   * Update a single layer
   */
  const updateLayer = useCallback(
    async (layerId, updates) => {
      const currentLayers = data?.layers || [];
      const updatedLayers = currentLayers.map((l) =>
        l.id === layerId ? { ...l, ...updates } : l
      );

      // Optimistic update
      mutate({ layers: updatedLayers }, false);

      const response = await fetch(`/api/ads/${adId}/layers`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ layers: [{ id: layerId, ...updates }] }),
      });

      const result = await response.json();
      if (!response.ok) {
        mutate(); // Revert on error
        throw new Error(result.error);
      }

      return result.layers;
    },
    [adId, data, mutate]
  );

  /**
   * Toggle layer visibility
   */
  const toggleVisibility = useCallback(
    (layerId) => {
      const layer = data?.layers?.find((l) => l.id === layerId);
      if (layer) {
        updateLayer(layerId, { is_visible: !layer.is_visible });
      }
    },
    [data, updateLayer]
  );

  /**
   * Set layer opacity
   */
  const setOpacity = useCallback(
    (layerId, opacity) => {
      updateLayer(layerId, { opacity: Math.max(0, Math.min(1, opacity)) });
    },
    [updateLayer]
  );

  /**
   * Update layer transform
   */
  const updateTransform = useCallback(
    (layerId, transform) => {
      updateLayer(layerId, { transform });
    },
    [updateLayer]
  );

  /**
   * Update text layer content
   */
  const updateTextContent = useCallback(
    (layerId, content) => {
      updateLayer(layerId, { content });
    },
    [updateLayer]
  );

  /**
   * Update text layer style
   */
  const updateTextStyle = useCallback(
    (layerId, style) => {
      const layer = data?.layers?.find((l) => l.id === layerId);
      if (layer) {
        updateLayer(layerId, { style: { ...layer.style, ...style } });
      }
    },
    [data, updateLayer]
  );

  /**
   * Add a new text layer
   */
  const addTextLayer = useCallback(
    async (textData) => {
      const response = await fetch(`/api/ads/${adId}/layers/add-text`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(textData),
      });

      const result = await response.json();
      if (!response.ok) throw new Error(result.error);

      mutate();
      return result.layer;
    },
    [adId, mutate]
  );

  /**
   * Reorder layers
   */
  const reorderLayers = useCallback(
    async (newOrder) => {
      const reorderedLayers = newOrder.map((id, index) => {
        const layer = data?.layers?.find((l) => l.id === id);
        return { ...layer, layer_order: index };
      });

      mutate({ layers: reorderedLayers }, false);

      const response = await fetch(`/api/ads/${adId}/layers`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ layers: reorderedLayers }),
      });

      const result = await response.json();
      if (!response.ok) {
        mutate();
        throw new Error(result.error);
      }

      return result.layers;
    },
    [adId, data, mutate]
  );

  return {
    layers: data?.layers || [],
    isLoading,
    isDecomposing,
    error: error?.message || data?.error,
    decompose,
    updateLayer,
    toggleVisibility,
    setOpacity,
    updateTransform,
    updateTextContent,
    updateTextStyle,
    addTextLayer,
    reorderLayers,
    refetch: () => mutate(),
  };
}
