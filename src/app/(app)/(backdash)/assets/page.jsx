"use client";

import { useState } from "react";
import Link from "next/link";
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
        return <PhotoIcon className="w-8 h-8 text-blue-500" />;
      case "video":
        return <VideoCameraIcon className="w-8 h-8 text-purple-500" />;
      case "document":
        return <DocumentIcon className="w-8 h-8 text-green-500" />;
      default:
        return <FolderIcon className="w-8 h-8 text-gray-500" />;
    }
  };

  const filteredAssets =
    activeTab === "all"
      ? assets
      : assets.filter((asset) => asset.type === activeTab);

  return (
    <div className="p-4 sm:p-6 lg:p-8 w-full">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">Media Assets</h1>
          <p className="text-gray-600 mt-2">
            Manage your images, videos, and documents
          </p>
        </div>
        <Link
          href="/campaigns/create"
          className="px-4 py-2 text-sm text-blue-600 hover:text-blue-700 border border-blue-600 rounded-lg hover:bg-blue-50 transition-colors"
        >
          ← Back to Campaigns
        </Link>
      </div>

      {/* Upload Section */}
      <div className="bg-gradient-to-br from-blue-50 to-purple-50 rounded-xl border-2 border-dashed border-blue-300 p-8 mb-6 text-center">
        <ArrowUpTrayIcon className="w-12 h-12 text-blue-600 mx-auto mb-4" />
        <h3 className="text-lg font-semibold text-gray-900 mb-2">
          Upload Media Assets
        </h3>
        <p className="text-gray-600 mb-4">
          Drag and drop files here, or click to browse
        </p>
        <button className="px-6 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors">
          Choose Files
        </button>
        <p className="text-xs text-gray-500 mt-3">
          Supported formats: JPG, PNG, GIF, MP4, MOV, PDF (Max 50MB)
        </p>
      </div>

      {/* Search and Filter */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-4 mb-6">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          <div className="flex-1 relative min-w-0">
            <MagnifyingGlassIcon className="w-5 h-5 text-gray-400 absolute left-3 top-1/2 transform -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search assets..."
              className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <div className="flex gap-2 overflow-x-auto pb-1">
            <button
              onClick={() => setActiveTab("all")}
              className={`px-3 sm:px-4 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                activeTab === "all"
                  ? "bg-blue-100 text-blue-700"
                  : "text-gray-600 hover:bg-gray-100"
              }`}
            >
              All
            </button>
            <button
              onClick={() => setActiveTab("image")}
              className={`px-3 sm:px-4 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                activeTab === "image"
                  ? "bg-blue-100 text-blue-700"
                  : "text-gray-600 hover:bg-gray-100"
              }`}
            >
              Images
            </button>
            <button
              onClick={() => setActiveTab("video")}
              className={`px-3 sm:px-4 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                activeTab === "video"
                  ? "bg-blue-100 text-blue-700"
                  : "text-gray-600 hover:bg-gray-100"
              }`}
            >
              Videos
            </button>
            <button
              onClick={() => setActiveTab("document")}
              className={`px-3 sm:px-4 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                activeTab === "document"
                  ? "bg-blue-100 text-blue-700"
                  : "text-gray-600 hover:bg-gray-100"
              }`}
            >
              Documents
            </button>
          </div>
        </div>
      </div>

      {/* Assets Grid */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-semibold text-gray-900">
            Your Assets ({filteredAssets.length})
          </h2>
          <select className="px-3 py-1 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500">
            <option>Recent</option>
            <option>Name A-Z</option>
            <option>Name Z-A</option>
            <option>Largest</option>
            <option>Smallest</option>
          </select>
        </div>

        {filteredAssets.length === 0 ? (
          <div className="text-center py-12">
            <FolderIcon className="w-16 h-16 text-gray-300 mx-auto mb-4" />
            <p className="text-gray-500">No assets found</p>
          </div>
        ) : (
          <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3 sm:gap-4">
            {filteredAssets.map((asset) => (
              <div
                key={asset.id}
                className="border border-gray-200 rounded-lg p-4 hover:shadow-lg transition-shadow cursor-pointer group"
              >
                <div className="flex flex-col items-center">
                  <div className="w-full h-32 bg-gray-50 rounded-lg flex items-center justify-center mb-3 group-hover:bg-gray-100 transition-colors">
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
                    <h3 className="font-medium text-gray-900 text-sm truncate mb-1">
                      {asset.name}
                    </h3>
                    <div className="flex justify-between text-xs text-gray-500">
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

      {/* Usage Tips */}
      <div className="mt-6 bg-blue-50 border border-blue-200 rounded-lg p-4">
        <h3 className="text-sm font-semibold text-blue-900 mb-2">💡 Tips</h3>
        <ul className="text-sm text-blue-800 space-y-1">
          <li>• Upload high-quality images for better ad performance</li>
          <li>• Use consistent branding across all your assets</li>
          <li>• Organize assets with descriptive names for easy searching</li>
          <li>• Videos should be under 30 seconds for optimal engagement</li>
        </ul>
      </div>
    </div>
  );
}
