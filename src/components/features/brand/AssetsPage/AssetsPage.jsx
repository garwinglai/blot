"use client";

import { CenteredLayout } from "@/components/layout";
import { useAssets } from "@/hooks/useAssets";
import { AssetGrid } from "./AssetGrid";
import { EmptyState } from "./EmptyState";
import { UploadZone } from "./UploadZone";
import { MagnifyingGlassIcon } from "@heroicons/react/24/outline";

const TABS = [
  { key: "all", label: "All" },
  { key: "image", label: "Images" },
  { key: "document", label: "Documents" },
];

export function AssetsPage() {
  const {
    activeTab,
    setActiveTab,
    searchQuery,
    setSearchQuery,
    assets,
    isLoading,
    isUploading,
    handleUpload,
    handleFileChange,
    handleRename,
    handleDelete,
    handleOpen,
    fileInputRef,
  } = useAssets();

  const hasAssets = assets.length > 0;
  const showEmptyState = !isLoading && !hasAssets && !searchQuery;

  return (
    <CenteredLayout>
      <div className="py-8">
        {/* Header */}
        <div className="flex items-center justify-between mb-2">
          <h1 className="text-3xl font-semibold text-ink">Assets</h1>
          <UploadZone
            onUpload={handleUpload}
            onFileChange={handleFileChange}
            fileInputRef={fileInputRef}
            isUploading={isUploading}
          />
        </div>
        <p className="text-slate mb-8">
          Upload and manage your brand assets. Supported: JPG, PNG, GIF, WebP, SVG, PDF (max 10MB)
        </p>

        {/* Tabs + Search */}
        {!showEmptyState && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
            {/* Filter Tabs */}
            <div className="flex gap-1 bg-silver rounded-lg p-1">
              {TABS.map((tab) => (
                <button
                  key={tab.key}
                  onClick={() => setActiveTab(tab.key)}
                  className={`px-4 py-2 text-sm font-medium rounded-md transition-colors ${
                    activeTab === tab.key
                      ? "bg-paper text-ink shadow-sm"
                      : "text-slate hover:text-ink"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Search */}
            <div className="relative">
              <MagnifyingGlassIcon className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search assets..."
                className="w-full sm:w-64 pl-10 pr-4 py-2 bg-paper border border-silver rounded-lg text-sm text-ink placeholder:text-slate outline-none focus:border-slate transition-colors"
              />
            </div>
          </div>
        )}

        {/* Content */}
        {isLoading ? (
          <div className="flex items-center justify-center py-20">
            <div className="w-8 h-8 border-2 border-silver border-t-plum rounded-full animate-spin" />
          </div>
        ) : showEmptyState ? (
          <EmptyState onUpload={handleUpload} />
        ) : hasAssets ? (
          <AssetGrid
            assets={assets}
            onRename={handleRename}
            onDelete={handleDelete}
            onOpen={handleOpen}
          />
        ) : (
          <div className="text-center py-20 text-slate">
            No assets match your search
          </div>
        )}
      </div>
    </CenteredLayout>
  );
}
