"use client";

import { createContext, useContext, useState, useCallback, useMemo } from "react";

const ImageWorkspaceContext = createContext(null);

/** @typedef {{ id: string, url: string, name: string, source?: 'user'|'generated' }} WorkingImage */

export function ImageWorkspaceProvider({ children }) {
  const [workingImages, setWorkingImages] = useState([]);
  const [draftImages, setDraftImages] = useState([]);
  const [focusedId, setFocusedId] = useState(null);

  const addImage = useCallback((img) => {
    setWorkingImages((prev) => {
      if (prev.some((i) => i.id === img.id)) return prev;
      return [...prev, { ...img, source: img.source || "user" }];
    });
    setFocusedId((prev) => prev || img.id);
  }, []);

  const addGeneratedImage = useCallback((url, name = "Generated") => {
    const id = `gen-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const img = { id, url, name, source: "generated" };
    addImage(img);
    return id;
  }, [addImage]);

  const removeImage = useCallback((id) => {
    setWorkingImages((prev) => prev.filter((i) => i.id !== id));
    setFocusedId((prev) => (prev === id ? null : prev));
  }, []);

  const clearWorkspace = useCallback(() => {
    setWorkingImages([]);
    setDraftImages([]);
    setFocusedId(null);
  }, []);

  const focusImage = useCallback((id) => setFocusedId(id), []);

  const syncDraftImages = useCallback((imgs) => {
    const list = imgs || [];
    setDraftImages(list);
    // Focus the most recently added (last in list) so dropped/inserted images show in the middle panel
    setFocusedId(list.length > 0 ? list[list.length - 1].id : null);
  }, []);

  const syncImagesFromHistory = useCallback((imgs) => {
    const list = imgs || [];
    setWorkingImages(list.map((img) => ({ ...img, source: img.source || "user" })));
    setFocusedId(list.length > 0 ? list[0].id : null);
  }, []);

  const displayImages = useMemo(() => {
    const seenIds = new Set(workingImages.map((i) => i.id));
    const seenUrls = new Set(workingImages.map((i) => i.url).filter(Boolean));
    const merged = [...workingImages];
    for (const img of draftImages) {
      if (!img?.url) continue;
      const isDuplicate = seenIds.has(img.id) || seenUrls.has(img.url);
      if (!isDuplicate) {
        seenIds.add(img.id);
        seenUrls.add(img.url);
        merged.push({ ...img, source: img.source || "user" });
      }
    }
    return merged;
  }, [draftImages, workingImages]);
  const focusedImage = displayImages.find((i) => i.id === focusedId) || displayImages[0];

  return (
    <ImageWorkspaceContext.Provider
      value={{
        workingImages,
        draftImages,
        displayImages,
        focusedImage,
        focusedId,
        addImage,
        addGeneratedImage,
        removeImage,
        clearWorkspace,
        focusImage,
        syncDraftImages,
        syncImagesFromHistory,
      }}
    >
      {children}
    </ImageWorkspaceContext.Provider>
  );
}

export function useImageWorkspace() {
  return useContext(ImageWorkspaceContext) || {};
}
