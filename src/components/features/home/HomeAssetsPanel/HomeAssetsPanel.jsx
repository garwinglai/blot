"use client";

import { useState, useCallback, lazy, Suspense } from "react";
import { useAssets, useIntegrations } from "@/hooks";
import { Modal, Button } from "@/components/ui";
import useAssetDrop from "./useAssetDrop";

// Download one asset via blob fetch so cross-origin signed URLs save (with the
// asset's name) instead of navigating; falls back to opening in a new tab.
async function downloadAsset(asset) {
  if (!asset?.url) return;
  try {
    const blob = await (await fetch(asset.url)).blob();
    const href = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = href;
    a.download = asset.name || "download";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(href);
  } catch {
    window.open(asset.url, "_blank");
  }
}
import HomeAssetsPanelToolbar from "./HomeAssetsPanelToolbar";
import HomeAssetsPanelContent from "./HomeAssetsPanelContent";
import HomeAssetsPanelFooter from "./HomeAssetsPanelFooter";

const CanvaImportModal = lazy(() => import("./CanvaImportModal/CanvaImportModal"));
const ShopifyImportModal = lazy(() => import("./ShopifyImportModal/ShopifyImportModal"));

export default function HomeAssetsPanel({ highlightUpload }) {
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

  const [blinkDismissed, setBlinkDismissed] = useState(false);
  const showBlink = !!highlightUpload && !blinkDismissed;

  // ⚠️ THE `assets_uploaded` WRITE THAT USED TO LIVE HERE IS GONE WITH THE
  // CHECKLIST THAT READ IT. Nothing else ever asked the question, and the
  // welcome tutorial counts creatives by the panels the owner opens rather than
  // by whether a file was picked. The blink itself is still real — it is the
  // `fromChecklist`-style highlight any caller can still request.
  const handleUploadClicked = useCallback(() => {
    if (highlightUpload) setBlinkDismissed(true);
  }, [highlightUpload]);

  const [canvaImportOpen, setCanvaImportOpen] = useState(false);
  const [shopifyImportOpen, setShopifyImportOpen] = useState(false);
  const inputId = "home-assets-upload";

  // Multi-select for bulk download / delete.
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const [showBulkDeleteConfirm, setShowBulkDeleteConfirm] = useState(false);

  const toggleSelect = useCallback((id) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const clearSelection = useCallback(() => setSelectedIds(new Set()), []);

  const handleBulkDownload = useCallback(async () => {
    const chosen = assets.filter((a) => selectedIds.has(a.id));
    for (const a of chosen) await downloadAsset(a);
  }, [assets, selectedIds]);

  const confirmBulkDelete = useCallback(async () => {
    const ids = [...selectedIds];
    for (const id of ids) await handleDelete(id);
    clearSelection();
    setShowBulkDeleteConfirm(false);
  }, [selectedIds, handleDelete, clearSelection]);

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
        selectedCount={selectedIds.size}
        onBulkDownload={handleBulkDownload}
        onBulkDelete={() => setShowBulkDeleteConfirm(true)}
        onClearSelection={clearSelection}
      />
      <HomeAssetsPanelContent
        isLoading={isLoading}
        assets={assets}
        isDragging={isDragging}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        onRename={handleRename}
        onCategoryChange={handleCategoryChange}
        isCollapsed={false}
        selectedIds={selectedIds}
        onToggleSelect={toggleSelect}
      />
      <HomeAssetsPanelFooter />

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

      <Modal
        isOpen={showBulkDeleteConfirm}
        onClose={() => setShowBulkDeleteConfirm(false)}
        title={`Delete ${selectedIds.size} asset${selectedIds.size === 1 ? "" : "s"}?`}
        showCloseButton
        darkBackdrop
        maxWidth="max-w-sm"
      >
        <p className="text-slate mb-6">This cannot be undone.</p>
        <div className="flex gap-3 justify-end">
          <Button variant="ghost" onClick={() => setShowBulkDeleteConfirm(false)}>
            Cancel
          </Button>
          <Button variant="danger" onClick={confirmBulkDelete}>
            Delete
          </Button>
        </div>
      </Modal>
    </div>
  );
}
