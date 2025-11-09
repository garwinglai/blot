"use client";

import BackdashPageContainer from "@/components/layout/BackdashPageContainer";
import PageHeader from "@/components/ui/PageHeader";
import UploadButton from "@/components/assets/UploadButton";
import AssetsGrid from "@/components/assets/AssetsGrid";
import { useAssets } from "@/hooks/useAssets";

const INFO_ITEMS = [
  { label: "Upload your assets", text: "upload your logo or other images you'd want to use in ads." },
  { label: "AI-powered creation", text: "our AI can use your assets as a starting point for new campaigns." },
  { label: "Always available", text: "your uploaded assets are ready to use across all campaigns." },
];

export default function AssetsPage() {
  const {
    activeTab,
    setActiveTab,
    searchQuery,
    setSearchQuery,
    filteredAssets,
    isLoading,
    isUploading,
    handleUpload,
    handleFileChange,
    handleAssetClick,
    handleDeleteAsset,
    fileInputRef,
  } = useAssets();

  if (isLoading) {
    return (
      <BackdashPageContainer>
        <div className="flex items-center justify-center py-20">
          <div className="text-neutral-dark">Loading assets...</div>
        </div>
      </BackdashPageContainer>
    );
  }

  return (
    <BackdashPageContainer>
      <PageHeader
        title="Assets"
        subtitle="Manage your images, videos, and documents."
        infoItems={INFO_ITEMS}
      />

      {/* Hidden file input */}
      <input
        type="file"
        ref={fileInputRef}
        onChange={handleFileChange}
        accept="image/jpeg,image/png,image/gif,image/webp,video/mp4,video/quicktime,video/x-msvideo,application/pdf"
        className="hidden"
      />

      <UploadButton onClick={handleUpload} isUploading={isUploading} />

      <AssetsGrid
        assets={filteredAssets}
        activeTab={activeTab}
        onTabChange={setActiveTab}
        searchQuery={searchQuery}
        onSearchChange={(e) => setSearchQuery(e.target.value)}
        onAssetClick={handleAssetClick}
        onDeleteAsset={handleDeleteAsset}
      />
    </BackdashPageContainer>
  );
}
