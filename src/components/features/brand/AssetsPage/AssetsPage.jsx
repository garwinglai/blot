"use client";

import { CenteredLayout } from "@/components/layout";
import { GradientTile } from "@/components/ui";
import { useAssets } from "@/hooks/useAssets";
import { AssetsToolbar } from "./AssetsToolbar";
import { AssetsUploadArea } from "./AssetsUploadArea";
import { AssetsContent } from "./AssetsContent";

export function AssetsPage() {
  const {
    activeTab,
    setActiveTab,
    searchQuery,
    setSearchQuery,
    sortBy,
    setSortBy,
    category,
    setCategory,
    assets,
    isLoading,
    isUploading,
    handleFileChange,
    handleRename,
    handleDelete,
    handleOpen,
    handleCategoryChange,
    fileInputRef,
  } = useAssets();

  return (
    <CenteredLayout>
      <div className="py-8">
        {/* Header */}
        <header className="mb-8">
          <h1 className="text-3xl font-semibold text-ink mb-2">Assets</h1>
          <p className="text-slate">Upload and manage your brand assets.</p>
          <p className="text-slate/60 text-sm mt-1">
            Supported: JPG, PNG, GIF, WebP, SVG, PDF (max 10MB)
          </p>
        </header>

        {/* Upload Area */}
        <div className="mb-6">
          <AssetsUploadArea
            onFileChange={handleFileChange}
            fileInputRef={fileInputRef}
            isUploading={isUploading}
          />
        </div>

        {/* Main Assets Tile */}
        <GradientTile className="overflow-hidden min-h-[400px]">
          <AssetsToolbar
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            sortBy={sortBy}
            onSortChange={setSortBy}
            category={category}
            onCategoryChange={setCategory}
          />
          <div className="p-4">
            <AssetsContent
              isLoading={isLoading}
              assets={assets}
              searchQuery={searchQuery}
              onClearSearch={() => setSearchQuery("")}
              onRename={handleRename}
              onDelete={handleDelete}
              onOpen={handleOpen}
              onCategoryChange={handleCategoryChange}
            />
          </div>
        </GradientTile>
      </div>
    </CenteredLayout>
  );
}
