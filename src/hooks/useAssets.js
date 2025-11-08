import { useState, useMemo } from "react";

// Mock assets data - will be replaced with real data from database
const MOCK_ASSETS = [
  {
    id: 1,
    name: "lumi_primary_logo_and_wordmark.png",
    type: "image",
    size: "245 KB",
    date: "Oct 10, 2024",
    url: "/logo/lumi_primary_logo_and_wordmark.png",
  },
  {
    id: 2,
    name: "product-hero.jpg",
    type: "image",
    size: "1.2 MB",
    date: "Oct 9, 2024",
    url: null,
  },
  {
    id: 3,
    name: "brand-video.mp4",
    type: "video",
    size: "15.3 MB",
    date: "Oct 8, 2024",
    url: null,
  },
  {
    id: 4,
    name: "brand-guidelines.pdf",
    type: "document",
    size: "892 KB",
    date: "Oct 7, 2024",
    url: null,
  },
];

export function useAssets() {
  const [activeTab, setActiveTab] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");

  // Filter assets based on active tab and search query
  const filteredAssets = useMemo(() => {
    let filtered = MOCK_ASSETS;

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
  }, [activeTab, searchQuery]);

  const handleUpload = () => {
    // TODO: Implement upload functionality
    console.log("Upload clicked");
  };

  const handleAssetClick = (asset) => {
    // TODO: Implement asset click functionality (e.g., open modal)
    console.log("Asset clicked:", asset);
  };

  return {
    activeTab,
    setActiveTab,
    searchQuery,
    setSearchQuery,
    filteredAssets,
    handleUpload,
    handleAssetClick,
  };
}
