"use client";

import { useAssets } from "@/hooks";
import useAssetDrop from "./useAssetDrop";
import HomeAssetsPanelHeader from "./HomeAssetsPanelHeader";
import HomeAssetsPanelToolbar from "./HomeAssetsPanelToolbar";
import HomeAssetsPanelContent from "./HomeAssetsPanelContent";
import HomeAssetsPanelFooter from "./HomeAssetsPanelFooter";

const GLASS_PANEL_CLASS =
  "h-[calc(100%-2rem)] min-h-0 bg-paper/70 backdrop-blur-md border border-slate/20 rounded-2xl shadow-sm flex flex-col overflow-hidden";

export default function HomeAssetsPanel({
  showCloseButton = false,
  onClose,
  fillWidth = false,
  onSaveWorkspaceImage,
}) {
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
    onWorkspaceImageDrop: onSaveWorkspaceImage,
  });

  const logoUrl = assets.find((a) => a.isLogo || a.assetCategory === "logo")?.url;
  const inputId = "home-assets-upload";

  return (
    <aside
      className={`shrink-0 ${fillWidth ? "w-full" : "w-[18.4rem]"} ${GLASS_PANEL_CLASS}`}
    >
      <HomeAssetsPanelHeader
        logoUrl={logoUrl}
        showCloseButton={showCloseButton}
        onClose={onClose}
      />
      <HomeAssetsPanelToolbar
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        category={category}
        onCategoryChange={setCategory}
        onUpload={handleFileChange}
        fileInputRef={fileInputRef}
        inputId={inputId}
        isUploading={isUploading}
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
      />
      <HomeAssetsPanelFooter />
    </aside>
  );
}
