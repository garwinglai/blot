"use client";

import { useAssets } from "@/hooks";
import useAssetDrop from "./useAssetDrop";
import HomeAssetsPanelToolbar from "./HomeAssetsPanelToolbar";
import HomeAssetsPanelContent from "./HomeAssetsPanelContent";
import HomeAssetsPanelFooter from "./HomeAssetsPanelFooter";

export default function HomeAssetsPanel() {
  const {
    searchQuery,
    setSearchQuery,
    category,
    setCategory,
    assets,
    isLoading,
    isUploading,
    handleFileChange,
    handleRename,
    handleDelete,
    handleCategoryChange,
    fileInputRef,
  } = useAssets();

  const { isDragging, handleDragOver, handleDragLeave, handleDrop } = useAssetDrop({
    isUploading,
    onFileChange: handleFileChange,
  });

  const inputId = "home-assets-upload";

  return (
    <div className="flex flex-col h-full overflow-hidden">
      <HomeAssetsPanelToolbar
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        category={category}
        onCategoryChange={setCategory}
        onUpload={handleFileChange}
        fileInputRef={fileInputRef}
        inputId={inputId}
        isUploading={isUploading}
        isCollapsed={false}
      />
      <HomeAssetsPanelContent
        isLoading={isLoading}
        assets={assets}
        isDragging={isDragging}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        onRename={handleRename}
        onDelete={handleDelete}
        onCategoryChange={handleCategoryChange}
        isCollapsed={false}
      />
      <HomeAssetsPanelFooter />
    </div>
  );
}
