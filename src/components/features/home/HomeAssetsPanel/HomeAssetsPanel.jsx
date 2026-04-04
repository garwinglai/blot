"use client";

import { useState, useCallback, lazy, Suspense } from "react";
import { useAssets, useIntegrations } from "@/hooks";
import { useGettingStarted } from "@/hooks/getting-started";
import useAssetDrop from "./useAssetDrop";
import HomeAssetsPanelToolbar from "./HomeAssetsPanelToolbar";
import HomeAssetsPanelContent from "./HomeAssetsPanelContent";
import HomeAssetsPanelFooter from "./HomeAssetsPanelFooter";

const CanvaImportModal = lazy(() => import("./CanvaImportModal/CanvaImportModal"));
const ShopifyImportModal = lazy(() => import("./ShopifyImportModal/ShopifyImportModal"));
const ProductManagementPanel = lazy(() => import("./ProductManagementPanel"));

export default function HomeAssetsPanel({ highlightUpload, showProducts, onShowProducts, onBackToAssets }) {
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

  const { integrations } = useIntegrations();
  const canvaConnected = integrations.some((i) => i.platform === "canva");
  const shopifyConnected = integrations.some((i) => i.platform === "shopify");

  const { markItemComplete } = useGettingStarted();
  const [blinkDismissed, setBlinkDismissed] = useState(false);
  const showBlink = !!highlightUpload && !blinkDismissed;

  const handleUploadClicked = useCallback(() => {
    if (highlightUpload) {
      setBlinkDismissed(true);
      markItemComplete("assets_uploaded");
    }
  }, [highlightUpload, markItemComplete]);

  const [canvaImportOpen, setCanvaImportOpen] = useState(false);
  const [shopifyImportOpen, setShopifyImportOpen] = useState(false);
  const inputId = "home-assets-upload";

  if (showProducts) {
    return (
      <Suspense fallback={<div className="flex-1 flex items-center justify-center text-[13px] text-slate/50">Loading...</div>}>
        <ProductManagementPanel />
      </Suspense>
    );
  }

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
        onCanvaImport={() => setCanvaImportOpen(true)}
        onShopifyImport={() => setShopifyImportOpen(true)}
        canvaConnected={canvaConnected}
        shopifyConnected={shopifyConnected}
        highlightUpload={showBlink}
        onUploadClicked={handleUploadClicked}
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
      <HomeAssetsPanelFooter onEditProducts={onShowProducts} />

      {canvaImportOpen && (
        <Suspense fallback={null}>
          <CanvaImportModal isOpen={canvaImportOpen} onClose={() => setCanvaImportOpen(false)} />
        </Suspense>
      )}
      {shopifyImportOpen && (
        <Suspense fallback={null}>
          <ShopifyImportModal isOpen={shopifyImportOpen} onClose={() => setShopifyImportOpen(false)} saveToProducts={false} />
        </Suspense>
      )}
    </div>
  );
}
