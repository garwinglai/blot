"use client";

import { useState } from "react";
import {
  PhotoIcon,
  VideoCameraIcon,
  DocumentIcon,
  FolderIcon,
  PlusIcon,
  MagnifyingGlassIcon,
  ArrowUpTrayIcon,
} from "@heroicons/react/24/outline";

export default function AssetsPage() {
  const [activeTab, setActiveTab] = useState("all");

  // Mock assets data - will be replaced with real data from database
  const assets = [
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

  const getAssetIcon = (type) => {
    switch (type) {
      case "image":
        return <PhotoIcon className="w-8 h-8 text-primary" />;
      case "video":
        return <VideoCameraIcon className="w-8 h-8 text-primary-light" />;
      case "document":
        return <DocumentIcon className="w-8 h-8 text-accent" />;
      default:
        return <FolderIcon className="w-8 h-8 text-neutral-dark" />;
    }
  };

  const filteredAssets =
    activeTab === "all"
      ? assets
      : assets.filter((asset) => asset.type === activeTab);

  return (
    <div className="p-4 sm:p-6 lg:p-8 w-full pt-16 sm:pt-20 lg:pt-24">
      {/* Header */}
      <div className="mb-8">
        <h1 className="text-3xl font-light text-bg-dark tracking-tight mb-3">Assets</h1>
        <p className="text-neutral-dark mb-4">
          Manage your images, videos, and documents.
        </p>
        <ul className="text-sm text-neutral-dark font-light space-y-2">
          <li>
            • <span className="text-bg-dark">Upload your assets:</span> upload your logo or other images you'd want to use in ads.
          </li>
          <li>
            • <span className="text-bg-dark">AI-powered creation:</span> our AI can use your assets as a starting point for new campaigns.
          </li>
          <li>
            • <span className="text-bg-dark">Always available:</span> your uploaded assets are ready to use across all campaigns.
          </li>
        </ul>
      </div>

      {/* Upload Section */}
      <div className="rounded-xl border-2 border-neutral-dark/30 p-4 mb-8">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          <div className="flex-1">
            <button className="w-full flex items-center justify-center gap-2 px-4 py-2 border border-neutral-dark/10 rounded-lg hover:bg-white/80 transition-all duration-300 bg-white/60">
              <ArrowUpTrayIcon className="w-4 h-4 text-primary" />
              <span className="text-sm font-light text-neutral-dark">Upload assets</span>
            </button>
          </div>
          <p className="text-xs text-neutral-dark/70 text-center sm:text-left">
            JPG, PNG, GIF, MP4, MOV, PDF (Max 50MB)
          </p>
        </div>
      </div>

      {/* Assets Grid */}
      <div>
        <div className="flex items-center gap-2 mb-4">
          <PhotoIcon className="w-5 h-5 text-primary" />
          <h2 className="text-xl font-light text-bg-dark">
            Your assets
          </h2>
        </div>
        <div className="rounded-xl border-2 border-neutral-dark/30 p-6">
          {/* Search and Filter */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 mb-6">
          <div className="flex-1 relative min-w-0">
            <MagnifyingGlassIcon className="w-5 h-5 text-neutral-dark/50 absolute left-3 top-1/2 transform -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search assets..."
              className="w-full pl-10 pr-4 py-2 border border-neutral-dark/10 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/30 bg-white/80 transition-all duration-300"
            />
          </div>
          <div className="flex gap-2 overflow-x-auto pb-1">
            <button
              onClick={() => setActiveTab("all")}
              className={`px-3 sm:px-4 py-2 rounded-lg text-sm font-light transition-all duration-300 whitespace-nowrap ${
                activeTab === "all"
                  ? "bg-primary text-white"
                  : "text-neutral-dark hover:bg-white/80"
              }`}
            >
              All
            </button>
            <button
              onClick={() => setActiveTab("image")}
              className={`px-3 sm:px-4 py-2 rounded-lg text-sm font-light transition-all duration-300 whitespace-nowrap ${
                activeTab === "image"
                  ? "bg-primary text-white"
                  : "text-neutral-dark hover:bg-white/80"
              }`}
            >
              Images
            </button>
            <button
              onClick={() => setActiveTab("video")}
              className={`px-3 sm:px-4 py-2 rounded-lg text-sm font-light transition-all duration-300 whitespace-nowrap ${
                activeTab === "video"
                  ? "bg-primary text-white"
                  : "text-neutral-dark hover:bg-white/80"
              }`}
            >
              Videos
            </button>
            <button
              onClick={() => setActiveTab("document")}
              className={`px-3 sm:px-4 py-2 rounded-lg text-sm font-light transition-all duration-300 whitespace-nowrap ${
                activeTab === "document"
                  ? "bg-primary text-white"
                  : "text-neutral-dark hover:bg-white/80"
              }`}
            >
              Documents
            </button>
          </div>
        </div>

        {filteredAssets.length === 0 ? (
          <div className="text-center py-12">
            <FolderIcon className="w-16 h-16 text-neutral-dark/30 mx-auto mb-4" />
            <p className="text-neutral-dark font-light">No assets found</p>
          </div>
        ) : (
          <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3 sm:gap-4">
            {filteredAssets.map((asset) => (
              <div
                key={asset.id}
                className="bg-white border border-neutral-dark/10 rounded-2xl p-4 hover:border-primary/30 transition-all duration-300 cursor-pointer group"
              >
                <div className="flex flex-col items-center">
                  <div className="w-full h-32 bg-white/60 rounded-xl flex items-center justify-center mb-3 group-hover:bg-white/80 transition-all duration-300">
                    {asset.url ? (
                      <img
                        src={asset.url}
                        alt={asset.name}
                        className="max-h-full max-w-full object-contain"
                      />
                    ) : (
                      getAssetIcon(asset.type)
                    )}
                  </div>
                  <div className="w-full">
                    <h3 className="font-light text-bg-dark text-sm truncate mb-1">
                      {asset.name}
                    </h3>
                    <div className="flex justify-between text-xs text-neutral-dark/70">
                      <span>{asset.size}</span>
                      <span>{asset.date}</span>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
        </div>
      </div>
    </div>
  );
}
