import { useState, useMemo, useEffect, useRef } from "react";

function formatFileSize(bytes) {
  if (bytes === 0) return "0 Bytes";
  const k = 1024;
  const sizes = ["Bytes", "KB", "MB", "GB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return Math.round(bytes / Math.pow(k, i)) + " " + sizes[i];
}

function formatDate(dateString) {
  const date = new Date(dateString);
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function useAssets() {
  const [activeTab, setActiveTab] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [assets, setAssets] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isUploading, setIsUploading] = useState(false);
  const fileInputRef = useRef(null);

  // Fetch assets on mount
  useEffect(() => {
    fetchAssets();
  }, []);

  const fetchAssets = async () => {
    try {
      setIsLoading(true);
      const response = await fetch("/api/assets");
      const data = await response.json();

      if (response.ok) {
        // Transform assets to match expected format
        const transformedAssets = data.assets.map((asset) => ({
          id: asset.id,
          name: asset.file_name,
          type: asset.file_type,
          size: formatFileSize(asset.file_size),
          date: formatDate(asset.created_at),
          url: asset.url,
          rawSize: asset.file_size,
        }));
        setAssets(transformedAssets);
      }
    } catch (error) {
      console.error("Failed to fetch assets:", error);
    } finally {
      setIsLoading(false);
    }
  };

  // Filter assets based on active tab and search query
  const filteredAssets = useMemo(() => {
    let filtered = assets;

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

    return filtered;
  }, [assets, activeTab, searchQuery]);

  const handleUpload = () => {
    fileInputRef.current?.click();
  };

  const handleFileChange = async (event) => {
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

      if (response.ok) {
        // Refresh assets list
        await fetchAssets();
      } else {
        alert(data.error || "Failed to upload file");
      }
    } catch (error) {
      console.error("Upload error:", error);
      alert("Failed to upload file");
    } finally {
      setIsUploading(false);
      // Reset file input
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  };

  const handleAssetClick = (asset) => {
    // Open asset in new tab
    if (asset.url) {
      window.open(asset.url, "_blank");
    }
  };

  const handleDeleteAsset = async (assetId) => {
    if (!confirm("Are you sure you want to delete this asset?")) {
      return;
    }

    try {
      const response = await fetch(`/api/assets?id=${assetId}`, {
        method: "DELETE",
      });

      if (response.ok) {
        // Remove asset from state
        setAssets((prev) => prev.filter((asset) => asset.id !== assetId));
      } else {
        const data = await response.json();
        alert(data.error || "Failed to delete asset");
      }
    } catch (error) {
      console.error("Delete error:", error);
      alert("Failed to delete asset");
    }
  };

  return {
    activeTab,
    setActiveTab,
    searchQuery,
    setSearchQuery,
    filteredAssets,
    isLoading,
    isUploading,
    handleUpload,
    handleFileChange,
    handleAssetClick,
    handleDeleteAsset,
    fileInputRef,
  };
}
