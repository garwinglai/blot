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
    setDraftImages(imgs || []);
    setFocusedId((prev) => {
      const list = imgs || [];
      if (list.length === 0) return prev;
      const ids = new Set(list.map((i) => i.id));
      return ids.has(prev) ? prev : list[0].id;
    });
  }, []);

  const displayImages = useMemo(
    () => (draftImages.length > 0 ? draftImages : workingImages),
    [draftImages, workingImages]
  );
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
      }}
    >
      {children}
    </ImageWorkspaceContext.Provider>
  );
}

export function useImageWorkspace() {
  return useContext(ImageWorkspaceContext) || {};
}
