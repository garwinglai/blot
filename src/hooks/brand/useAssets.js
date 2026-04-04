"use client";

import { useState, useMemo, useRef, useCallback } from "react";
import useSWR, { mutate as globalMutate } from "swr";
import { transformAssetForDisplay, filterAssets, sortAssets } from "@/lib/utils/assetTransforms";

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
  const [category, setCategory] = useState("all");
  const [isUploading, setIsUploading] = useState(false);
  const fileInputRef = useRef(null);

  const { data: assets = [], error, isLoading, mutate } = useSWR("assets", fetchAssets, {
    revalidateOnFocus: false,
    revalidateOnReconnect: false,
    dedupingInterval: 60000,
  });

  // Transform and filter assets
  const filteredAssets = useMemo(() => {
    const transformed = assets.map(transformAssetForDisplay);
    const filtered = filterAssets(transformed, { activeTab, searchQuery, category });
    return sortAssets(filtered, sortBy);
  }, [assets, activeTab, searchQuery, sortBy, category]);

  const uploadFile = useCallback(async (file) => {
    if (!file) return null;
    try {
      setIsUploading(true);
      const formData = new FormData();
      formData.append("file", file);

      const response = await fetch("/api/assets/upload", { method: "POST", body: formData });
      const data = await response.json();

      if (response.ok && data.asset) {
        mutate((prev) => [data.asset, ...(prev || [])], false);
        if (data.wasRenamed) {
          alert(`A file named "${data.originalName}" already exists. Saved as "${data.asset.file_name}" instead.`);
        }
        return data.asset;
      }
      throw new Error(data.error || "Failed to upload file");
    } catch (error) {
      console.error("Upload error:", error);
      throw error;
    } finally {
      setIsUploading(false);
    }
  }, [mutate]);

  const handleFileChange = useCallback(
    async (event) => {
      const files = Array.from(event.target.files || []);
      if (files.length === 0) return;
      for (const file of files) {
        try {
          await uploadFile(file);
        } catch (error) {
          console.error("Upload error:", error.message);
        }
      }
      if (fileInputRef.current) fileInputRef.current.value = "";
    },
    [uploadFile]
  );

  const handleRename = useCallback(async (assetId, newName) => {
    const response = await fetch("/api/assets", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: assetId, file_name: newName }),
    });
    const data = await response.json();

    if (response.ok && data.asset) {
      mutate((prev) => prev?.map((a) => (a.id === assetId ? { ...a, file_name: data.asset.file_name } : a)), false);
      if (data.wasRenamed) alert(`"${data.originalName}" already exists. Saved as "${data.asset.file_name}" instead.`);
      return data.asset.file_name;
    }
    throw new Error(data.error || "Failed to rename asset");
  }, [mutate]);

  const handleDelete = useCallback(async (assetId) => {
    mutate((prev) => prev?.filter((a) => a.id !== assetId), false);
    const response = await fetch(`/api/assets?id=${assetId}`, { method: "DELETE" });
    if (!response.ok) {
      mutate();
      const data = await response.json();
      throw new Error(data.error || "Failed to delete asset");
    }
    globalMutate("shopify-products");
  }, [mutate]);

  const handleOpen = useCallback((asset) => {
    if (asset.url) window.open(asset.url, "_blank");
  }, []);

  const handleCategoryChange = useCallback(async (assetId, newCategory) => {
    // Optimistic update
    mutate((prev) => prev?.map((a) => (a.id === assetId ? { ...a, asset_category: newCategory, is_logo: newCategory === "logo" } : a)), false);

    const response = await fetch("/api/assets/category", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: assetId, asset_category: newCategory }),
    });

    if (!response.ok) {
      // Rollback on error
      mutate();
      const data = await response.json();
      throw new Error(data.error || "Failed to update category");
    }
  }, [mutate]);

  const handlePriceChange = useCallback(async (assetId, priceCents) => {
    // Optimistic update
    mutate((prev) => prev?.map((a) => (a.id === assetId ? { ...a, price_cents: priceCents } : a)), false);

    const response = await fetch(`/api/assets/${assetId}/price`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ priceCents }),
    });

    if (!response.ok) {
      mutate();
      const data = await response.json();
      throw new Error(data.error || "Failed to update price");
    }
  }, [mutate]);

  return {
    activeTab, setActiveTab,
    searchQuery, setSearchQuery,
    sortBy, setSortBy,
    category, setCategory,
    assets: filteredAssets,
    rawAssets: assets,
    isLoading, isUploading, error,
    handleFileChange, uploadFile, handleRename, handleDelete, handleOpen, handleCategoryChange, handlePriceChange,
    refetch: mutate,
    fileInputRef,
  };
}
