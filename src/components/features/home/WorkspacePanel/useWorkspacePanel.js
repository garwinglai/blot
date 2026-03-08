"use client";

import { useState, useCallback, useMemo } from "react";

/** @typedef {{ id: string, url: string, name: string, source?: 'user'|'generated' }} WorkingImage */

export default function useWorkspacePanel() {
  const [workingImages, setWorkingImages] = useState([]);
  const [draftImages, setDraftImages] = useState([]);
  const [focusedId, setFocusedId] = useState(null);
  const [isExpanded, setIsExpanded] = useState(false);

  const addImage = useCallback((img) => {
    setWorkingImages((prev) => {
      if (prev.some((i) => i.id === img.id)) return prev;
      return [...prev, { ...img, source: img.source || "user" }];
    });
    setFocusedId((prev) => prev || img.id);
  }, []);

  const syncDraftImages = useCallback((imgs) => {
    const list = imgs || [];
    setDraftImages(list);
    setFocusedId(list.length > 0 ? list[list.length - 1].id : null);
  }, []);

  const syncImagesFromHistory = useCallback((imgs) => {
    const list = (imgs || []).map((img) => ({ ...img, source: img.source || "user" }));
    setWorkingImages((prev) => {
      const byId = new Map(list.map((img) => [img.id, img]));
      const byUrl = new Map(list.map((img) => [img.url, img]));
      // Keep existing working images that aren't in the incoming list (recently added via addImage)
      const extra = prev.filter((img) => !byId.has(img.id) && !byUrl.has(img.url));
      return [...list, ...extra];
    });
    setFocusedId((prev) => {
      // Keep current focus if still valid, otherwise pick first from incoming
      const allIds = new Set(list.map((img) => img.id));
      if (prev && allIds.has(prev)) return prev;
      return list.length > 0 ? list[0].id : prev;
    });
  }, []);

  const removeImage = useCallback((id) => {
    setWorkingImages((prev) => prev.filter((i) => i.id !== id));
    setFocusedId((prev) => (prev === id ? null : prev));
  }, []);

  const markImageSaved = useCallback((id) => {
    setWorkingImages((prev) =>
      prev.map((i) => (i.id === id ? { ...i, savedToAssets: true } : i))
    );
  }, []);

  const clearAll = useCallback(() => {
    setWorkingImages([]);
    setDraftImages([]);
    setFocusedId(null);
    setIsExpanded(false);
  }, []);

  const focusImage = useCallback((id) => {
    setFocusedId(id);
    setIsExpanded(true);
  }, []);

  const expand = useCallback(() => {
    setIsExpanded(true);
  }, []);

  const displayImages = useMemo(() => {
    const seenIds = new Set(workingImages.map((i) => i.id));
    const seenUrls = new Set(workingImages.map((i) => i.url).filter(Boolean));
    const merged = [...workingImages];
    for (const img of draftImages) {
      if (!img?.url) continue;
      if (seenIds.has(img.id) || seenUrls.has(img.url)) continue;
      seenIds.add(img.id);
      seenUrls.add(img.url);
      merged.push({ ...img, source: img.source || "user" });
    }
    return merged;
  }, [draftImages, workingImages]);

  const focusedImage = displayImages.find((i) => i.id === focusedId) || displayImages[0];

  return {
    workingImages,
    draftImages,
    displayImages,
    focusedImage,
    focusedId,
    addImage,
    removeImage,
    markImageSaved,
    syncDraftImages,
    syncImagesFromHistory,
    clearAll,
    focusImage,
    isExpanded,
    setIsExpanded,
    expand,
  };
}
