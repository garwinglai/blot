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
    handleUpload,
    handleAssetClick,
  } = useAssets();

  return (
    <BackdashPageContainer>
      <PageHeader
        title="Assets"
        subtitle="Manage your images, videos, and documents."
        infoItems={INFO_ITEMS}
      />

      <UploadButton onClick={handleUpload} />

      <AssetsGrid
        assets={filteredAssets}
        activeTab={activeTab}
        onTabChange={setActiveTab}
        searchQuery={searchQuery}
        onSearchChange={(e) => setSearchQuery(e.target.value)}
        onAssetClick={handleAssetClick}
      />
    </BackdashPageContainer>
  );
}
