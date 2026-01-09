"use client";

import { useState, useMemo, useRef, useCallback } from "react";
import useSWR from "swr";
import { formatDate } from "@/lib/utils";

// Utilities
function formatFileSize(bytes) {
  if (bytes === 0) return "0 B";
  const k = 1024;
  const sizes = ["B", "KB", "MB", "GB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return Math.round(bytes / Math.pow(k, i)) + " " + sizes[i];
}

// Fetcher for SWR
const fetchAssets = async () => {
  const response = await fetch("/api/assets");
  if (!response.ok) throw new Error("Failed to fetch assets");
  const data = await response.json();
  return data.assets || [];
};

export function useAssets() {
  const [activeTab, setActiveTab] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [sortBy, setSortBy] = useState("newest");
  const [isUploading, setIsUploading] = useState(false);
  const fileInputRef = useRef(null);

  // SWR for data fetching with caching
  const { data: assets = [], error, isLoading, mutate } = useSWR(
    "assets",
    fetchAssets,
    {
      revalidateOnFocus: false,
      revalidateOnReconnect: false,
      dedupingInterval: 60000,
    }
  );

  // Transform assets for display
  const transformedAssets = useMemo(() => {
    return assets.map((asset) => ({
      id: asset.id,
      name: asset.file_name,
      type: asset.file_type,
      size: formatFileSize(asset.file_size),
      date: formatDate(asset.created_at),
      url: asset.url,
      mimeType: asset.mime_type,
      rawSize: asset.file_size,
      rawDate: new Date(asset.created_at).getTime(),
      isLogo: asset.is_logo || false,
    }));
  }, [assets]);

  // Filter and sort assets
  const filteredAssets = useMemo(() => {
    let filtered = transformedAssets;

    // Filter by type
    if (activeTab !== "all") {
      filtered = filtered.filter((asset) => asset.type === activeTab);
    }

    // Filter by search query
    if (searchQuery.trim()) {
      const query = searchQuery.toLowerCase();
      filtered = filtered.filter((asset) =>
        asset.name.toLowerCase().includes(query)
      );
    }

    // Sort assets
    const sorted = [...filtered];
    switch (sortBy) {
      case "newest":
        sorted.sort((a, b) => b.rawDate - a.rawDate);
        break;
      case "oldest":
        sorted.sort((a, b) => a.rawDate - b.rawDate);
        break;
      case "name-asc":
        sorted.sort((a, b) => a.name.localeCompare(b.name));
        break;
      case "name-desc":
        sorted.sort((a, b) => b.name.localeCompare(a.name));
        break;
      case "size-desc":
        sorted.sort((a, b) => b.rawSize - a.rawSize);
        break;
      case "size-asc":
        sorted.sort((a, b) => a.rawSize - b.rawSize);
        break;
      default:
        break;
    }

    return sorted;
  }, [transformedAssets, activeTab, searchQuery, sortBy]);

  // File change handler (triggered by file input)
  const handleFileChange = useCallback(async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;

    try {
      setIsUploading(true);

      const formData = new FormData();
      formData.append("file", file);

      const response = await fetch("/api/assets/upload", {
        method: "POST",
        body: formData,
      });

      const data = await response.json();

      if (response.ok && data.asset) {
        // Optimistically add to cache
        mutate((prev) => [data.asset, ...(prev || [])], false);

        // Show message if file was renamed due to duplicate
        if (data.wasRenamed) {
          alert(`A file named "${data.originalName}" already exists. Saved as "${data.asset.file_name}" instead.`);
        }
      } else {
        throw new Error(data.error || "Failed to upload file");
      }
    } catch (error) {
      console.error("Upload error:", error);
      alert(error.message || "Failed to upload file");
    } finally {
      setIsUploading(false);
      // Reset file input
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  }, [mutate]);

  // Rename handler
  const handleRename = useCallback(async (assetId, newName) => {
    try {
      const response = await fetch("/api/assets", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: assetId, file_name: newName }),
      });

      const data = await response.json();

      if (response.ok && data.asset) {
        // Update cache with new name
        mutate(
          (prev) =>
            prev?.map((a) =>
              a.id === assetId ? { ...a, file_name: data.asset.file_name } : a
            ),
          false
        );

        // Show message if file was renamed due to duplicate
        if (data.wasRenamed) {
          alert(`"${data.originalName}" already exists. Saved as "${data.asset.file_name}" instead.`);
        }

        return data.asset.file_name; // Return sanitized/unique name
      } else {
        throw new Error(data.error || "Failed to rename asset");
      }
    } catch (error) {
      console.error("Rename error:", error);
      throw error;
    }
  }, [mutate]);

  // Delete handler
  const handleDelete = useCallback(async (assetId) => {
    try {
      // Optimistically remove from cache
      mutate((prev) => prev?.filter((a) => a.id !== assetId), false);

      const response = await fetch(`/api/assets?id=${assetId}`, {
        method: "DELETE",
      });

      if (!response.ok) {
        // Revert on failure
        mutate();
        const data = await response.json();
        throw new Error(data.error || "Failed to delete asset");
      }
    } catch (error) {
      console.error("Delete error:", error);
      alert(error.message || "Failed to delete asset");
    }
  }, [mutate]);

  // Open asset in new tab
  const handleOpen = useCallback((asset) => {
    if (asset.url) {
      window.open(asset.url, "_blank");
    }
  }, []);

  return {
    // State
    activeTab,
    setActiveTab,
    searchQuery,
    setSearchQuery,
    sortBy,
    setSortBy,

    // Data
    assets: filteredAssets,
    isLoading,
    isUploading,
    error,

    // Actions
    handleFileChange,
    handleRename,
    handleDelete,
    handleOpen,
    refetch: mutate,

    // Refs
    fileInputRef,
  };
}
