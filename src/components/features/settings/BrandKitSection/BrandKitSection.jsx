"use client";

import { useState, useEffect } from "react";

import { useBrandKit } from "@/hooks";
import { ImportHero } from "../../brand/ImportHero";
import { useImportBrand } from "./useImportBrand";
import BusinessTab from "./BusinessTab";
import BrandTab from "./BrandTab";
import { KnowsTab } from "./KnowsTab";
import BrandKitSkeleton from "./BrandKitSkeleton";
import ReimportConfirmModal from "./ReimportConfirmModal";
import BrandKitTabs from "./BrandKitTabs";
import SaveStatus from "./SaveStatus";

// What the business IS, the rules every ad obeys (Brand), and what Blot KNOWS about it.
//
// ⚠️ THE KIT IS RULES, THE KNOWLEDGE IS A POOL (owner call 2026-10-01). Form fields shaped like
// ad copy (value props, voice examples) were copied into ad after ad; facts with sources are
// material the ad step builds from. See business_facts.
//
// ⚠️ The keys are deep-link targets stored in panelData. Renaming one breaks
// saved links. BrandKitPanel.mapLegacyTab maps old keys onto current ones.
export const TABS = [
  { key: "business", label: "Business" },
  { key: "brand", label: "Brand" },
  // Key stays "avatar" for saved links.
  { key: "avatar", label: "Business Context" },
];

const VALID_TAB_KEYS = new Set(TABS.map((t) => t.key));

export function BrandKitSection({ initialTab = "business" }) {
  const brandKit = useBrandKit();
  const { handleImport, cancelImport, isImporting, importError, progress, elapsedSeconds, scrapeGaps, clearError } = useImportBrand();
  const [activeTab, setActiveTab] = useState(
    VALID_TAB_KEYS.has(initialTab) ? initialTab : "business"
  );

  // Sync activeTab when initialTab arrives via deep-link (panelData populates
  // after mount, so the initial useState above sees the default).
  useEffect(() => {
    if (VALID_TAB_KEYS.has(initialTab)) setActiveTab(initialTab);
  }, [initialTab]);

  const hasExistingData = Boolean(
    brandKit.business?.business_name ||
    brandKit.colors?.primary?.[0]?.hex ||
    brandKit.colors?.secondary?.[0]?.hex
  );

  // A re-import replaces every field the owner has not locked, so it asks first.
  const [pendingUrl, setPendingUrl] = useState(null);
  const startImport = (url) => (hasExistingData ? setPendingUrl(url) : handleImport(url));
  const confirmImport = () => {
    const url = pendingUrl;
    setPendingUrl(null);
    handleImport(url);
  };

  if (brandKit.error) {
    return <p className="text-apricot-deep px-4 @min-[480px]:px-8 py-8">Failed to load brand kit.</p>;
  }

  const showSkeleton = brandKit.loading || isImporting;

  // ⚠️ Only the body scrolls. Title, website row and tabs are chrome, so they stay put, and
  // every block sits on the same px-4 / px-8 edge. pr-10 on the title row keeps the save
  // status clear of the panel's close button (absolute top-3 right-3).
  return (
    <div className="flex flex-col h-full min-h-0">
      <div className="shrink-0 px-4 @min-[480px]:px-8 pt-3">
        <div className="flex items-baseline justify-between gap-3 pr-10 @min-[480px]:pr-6">
          <h2 className="text-lg font-semibold text-ink">Brand Kit</h2>
          <SaveStatus status={brandKit.saveStatus} />
        </div>
        <div className="mt-3">
          <ImportHero
            onImport={startImport}
            onCancel={cancelImport}
            isLoading={isImporting}
            hasExistingData={hasExistingData}
            error={importError}
            onClearError={clearError}
            progress={progress}
            elapsedSeconds={elapsedSeconds}
            sourceUrl={brandKit.business?.source_url}
          />
        </div>
        <BrandKitTabs tabs={TABS} active={activeTab} onSelect={setActiveTab} />
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto px-4 @min-[480px]:px-8 pt-5 pb-12">
        {showSkeleton ? (
          <BrandKitSkeleton />
        ) : (
          <>
            {activeTab === "business" && <BusinessTab brandKit={brandKit} scrapeGaps={scrapeGaps} />}
            {activeTab === "brand" && <BrandTab brandKit={brandKit} scrapeGaps={scrapeGaps} />}
            {activeTab === "avatar" && <KnowsTab brandKit={brandKit} />}
          </>
        )}
      </div>

      <ReimportConfirmModal
        isOpen={Boolean(pendingUrl)}
        onConfirm={confirmImport}
        onCancel={() => setPendingUrl(null)}
      />
    </div>
  );
}
