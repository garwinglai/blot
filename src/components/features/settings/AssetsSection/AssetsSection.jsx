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
    <div>
      <div className="mb-3">
        <AssetsUploadArea
          onFileChange={handleFileChange}
          fileInputRef={fileInputRef}
          isUploading={isUploading}
        />
      </div>

      <GradientTile>
        <AssetsToolbar
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          sortBy={sortBy}
          onSortChange={setSortBy}
          category={category}
          onCategoryChange={setCategory}
        />
        <div className="p-3">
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
