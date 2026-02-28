"use client";

import { GradientTile } from "@/components/ui";
import { useAssets } from "@/hooks";
import { AssetsToolbar } from "../../brand/AssetsPage/AssetsToolbar";
import { AssetsUploadArea } from "../../brand/AssetsPage/AssetsUploadArea";
import { AssetsContent } from "../../brand/AssetsPage/AssetsContent";

export function AssetsSection() {
  const {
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
    <div className="pb-12">
      <p className="text-slate mb-1">Upload and manage your brand assets.</p>
      <p className="text-slate/60 text-sm mb-6">
        Supported: JPG, PNG, GIF, WebP, SVG, PDF (max 10MB)
      </p>

      <div className="mb-6">
        <AssetsUploadArea
          onFileChange={handleFileChange}
          fileInputRef={fileInputRef}
          isUploading={isUploading}
        />
      </div>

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
  );
}
