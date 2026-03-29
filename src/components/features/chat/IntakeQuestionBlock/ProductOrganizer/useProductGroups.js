"use client";

import { useState, useCallback, useMemo } from "react";

let groupCounter = 1;

function createGroup(name, imageIds = []) {
  return { id: `group_${groupCounter++}`, name, imageIds };
}

/**
 * State management for a single product's images.
 * 1 product per campaign — always exactly 1 group.
 * @param {Array|null} initialGroups - Restored group from navigate-back
 * @param {string|null} initialProductName - Restored product name
 */
export function useProductGroups(initialGroups, initialProductName) {
  const [groups, setGroups] = useState(() => {
    if (initialGroups?.length) {
      return [createGroup(initialGroups[0].name, initialGroups[0].images.map((i) => i.id))];
    }
    return [createGroup("Product")];
  });

  const [productName, setProductName] = useState(initialProductName || initialGroups?.[0]?.name || "");

  const removeImage = useCallback((imageId) => {
    setGroups((prev) => prev.map((g) => ({
      ...g,
      imageIds: g.imageIds.filter((id) => id !== imageId),
    })));
  }, []);

  const addImageToGroup = useCallback((imageId, _groupId) => {
    setGroups((prev) => {
      if (prev[0].imageIds.includes(imageId)) return prev;
      return [{ ...prev[0], imageIds: [...prev[0].imageIds, imageId] }];
    });
  }, []);

  /** Auto-fill product name from first image if not yet set. */
  const autoFillProductName = useCallback((imageName) => {
    setProductName((prev) => prev || imageName || "");
  }, []);

  const buildProductGroups = useCallback((imageMap) => {
    const group = groups[0];
    if (!group.imageIds.length) return [];
    return [{
      name: productName || group.name,
      images: group.imageIds
        .map((id) => imageMap.get(id))
        .filter(Boolean)
        .map((img) => ({ id: img.id, url: img.url, name: img.name || "Product" })),
    }];
  }, [groups, productName]);

  const allImageIds = useMemo(() => new Set(groups[0].imageIds), [groups]);

  const groupCount = useMemo(() => (groups[0].imageIds.length > 0 ? 1 : 0), [groups]);

  return {
    groups,
    removeImage,
    addImageToGroup,
    autoFillProductName,
    buildProductGroups,
    groupCount,
    allImageIds,
    productName,
    setProductName,
  };
}
