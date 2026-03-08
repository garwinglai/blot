"use client";

import { useState, useCallback, useMemo } from "react";

let groupCounter = 1;

function createGroup(name, imageIds = []) {
  return { id: `group_${groupCounter++}`, name, imageIds };
}

/**
 * State management for product grouping.
 * @param {Array|null} initialGroups - Restored groups from navigate-back
 * @param {Set} selectedIds - Currently selected image IDs
 */
export function useProductGroups(initialGroups) {
  const [groups, setGroups] = useState(() => {
    if (initialGroups?.length) {
      return initialGroups.map((g) => createGroup(g.name, g.images.map((i) => i.id)));
    }
    return [createGroup("Product 1")];
  });

  const addGroup = useCallback(() => {
    setGroups((prev) => [...prev, createGroup(`Product ${prev.length + 1}`)]);
  }, []);

  const removeGroup = useCallback((groupId) => {
    setGroups((prev) => {
      const target = prev.find((g) => g.id === groupId);
      if (!target || prev.length <= 1) return prev;
      const orphanIds = target.imageIds;
      return prev
        .filter((g) => g.id !== groupId)
        .map((g, i) => i === 0 ? { ...g, imageIds: [...g.imageIds, ...orphanIds] } : g);
    });
  }, []);

  const renameGroup = useCallback((groupId, name) => {
    setGroups((prev) => prev.map((g) => g.id === groupId ? { ...g, name } : g));
  }, []);

  const moveImage = useCallback((imageId, fromGroupId, toGroupId) => {
    if (fromGroupId === toGroupId) return;
    setGroups((prev) => prev.map((g) => {
      if (g.id === fromGroupId) return { ...g, imageIds: g.imageIds.filter((id) => id !== imageId) };
      if (g.id === toGroupId) return { ...g, imageIds: [...g.imageIds, imageId] };
      return g;
    }));
  }, []);

  const removeImage = useCallback((imageId) => {
    setGroups((prev) => prev.map((g) => ({
      ...g,
      imageIds: g.imageIds.filter((id) => id !== imageId),
    })));
  }, []);

  const syncSelection = useCallback((selectedIds) => {
    setGroups((prev) => {
      const allGroupedIds = new Set(prev.flatMap((g) => g.imageIds));
      const newIds = [...selectedIds].filter((id) => !allGroupedIds.has(id));
      const removedIds = [...allGroupedIds].filter((id) => !selectedIds.has(id));
      if (!newIds.length && !removedIds.length) return prev;
      const removeSet = new Set(removedIds);
      const updated = prev.map((g) => ({
        ...g,
        imageIds: g.imageIds.filter((id) => !removeSet.has(id)),
      }));
      if (newIds.length) updated[0] = { ...updated[0], imageIds: [...updated[0].imageIds, ...newIds] };
      return updated;
    });
  }, []);

  const buildProductGroups = useCallback((imageMap) => {
    return groups
      .filter((g) => g.imageIds.length > 0)
      .map((g) => ({
        name: g.name,
        images: g.imageIds
          .map((id) => imageMap.get(id))
          .filter(Boolean)
          .map((img) => ({ id: img.id, url: img.url, name: img.name || "Product" })),
      }));
  }, [groups]);

  const allImageIds = useMemo(() => new Set(groups.flatMap((g) => g.imageIds)), [groups]);

  const groupCount = useMemo(() => groups.filter((g) => g.imageIds.length > 0).length, [groups]);

  const addImageToGroup = useCallback((imageId, groupId) => {
    setGroups((prev) => {
      if (prev.some((g) => g.imageIds.includes(imageId))) return prev;
      return prev.map((g) => g.id === groupId ? { ...g, imageIds: [...g.imageIds, imageId] } : g);
    });
  }, []);

  return { groups, addGroup, removeGroup, renameGroup, moveImage, removeImage, addImageToGroup, syncSelection, buildProductGroups, groupCount, allImageIds };
}
