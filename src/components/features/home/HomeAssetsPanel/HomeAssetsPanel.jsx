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
  isCollapsed = false,
  onToggleCollapse,
}) {
  const {
    searchQuery,
    setSearchQuery,
    category,
    setCategory,
    assets,
    rawAssets,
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

  const logoUrl = rawAssets.find((a) => a.is_logo || a.asset_category === "logo")?.url;
  const inputId = "home-assets-upload";

  return (
    <aside
      className={`shrink-0 ${fillWidth ? "w-full" : isCollapsed ? "w-[7.5rem]" : "w-[18.4rem]"} transition-[width] duration-200 ${GLASS_PANEL_CLASS}`}
    >
      <HomeAssetsPanelHeader
        logoUrl={logoUrl}
        showCloseButton={showCloseButton}
        onClose={onClose}
        isCollapsed={isCollapsed}
        onToggleCollapse={onToggleCollapse}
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
        isCollapsed={isCollapsed}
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
        isCollapsed={isCollapsed}
      />
      {!isCollapsed && <HomeAssetsPanelFooter />}
    </aside>
  );
}
