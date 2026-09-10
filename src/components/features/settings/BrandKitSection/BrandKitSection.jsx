"use client";

import { useState, useEffect } from "react";
import { ChevronDownIcon, ChevronUpIcon } from "@heroicons/react/24/outline";

import { useBrandKit } from "@/hooks";
import { ImportHero } from "../../brand/ImportHero";
import { useImportBrand } from "./useImportBrand";
import BusinessTab from "./BusinessTab";
import BrandTab from "./BrandTab";
import { ImagesSection } from "@/components/features/brand/ImagesSection";
import VoiceTab from "./VoiceTab";
import AvatarTab from "./AvatarTab";
import AudienceTab from "./AudienceTab";
import BrandKitSkeleton from "./BrandKitSkeleton";

// Ordered as the work is done: what the business IS, how it LOOKS, how it
// SOUNDS, who it is FOR, and who it can be shown TO.
//
// ⚠️ THE KEYS ARE DEEP-LINK TARGETS. "creative" and "customers" are still
// pointed at by stored panelData; BrandKitPanel.mapLegacyTab maps them onto
// "voice" and "audience" so an old link never silently lands on Business.
export const TABS = [
  { key: "business", label: "Business" },
  { key: "brand", label: "Brand" },
  // What Blot pulled off their own site. Sits next to Brand because it answers the
  // same question — what does this business already look like — and because an owner
  // who is never shown these has no way to know the crawl saved them anything.
  { key: "images", label: "Images" },
  { key: "voice", label: "Voice" },
  // ⚠️ THE KEY STAYS "avatar", THE LABEL DOES NOT. "Avatar" is marketer's
  // jargon: half the people reading this tab strip think it means their profile
  // picture, which is a different thing this app also has. The key is a
  // deep-link target stored in panelData, so renaming it would break saved
  // links. Fix the label, not the tooltip.
  { key: "avatar", label: "Your Buyer" },
  { key: "audience", label: "Audience" },
];

const VALID_TAB_KEYS = new Set(TABS.map((t) => t.key));

export function BrandKitSection({ initialTab = "business" }) {
  const brandKit = useBrandKit();
  const { handleImport, cancelImport, isImporting, importError, progress, elapsedSeconds, clearError } = useImportBrand();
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

  // Default expanded — the URL piece is a primary action surface, not a
  // settings detail. Users can still collapse manually via the chevron-up.
  // During import, force expanded so progress shows regardless.
  const [importExpanded, setImportExpanded] = useState(true);
  const showImport = importExpanded || isImporting;

  if (brandKit.error) {
    return <p className="text-apricot-deep py-8">Failed to load brand kit.</p>;
  }

  const showSkeleton = brandKit.loading || isImporting;

  return (
    <div className="relative flex flex-col min-h-full px-1">
      <div className="space-y-2 p-4 @min-[480px]:p-8 mb-4 border-b border-silver/20">
        {showImport ? (
          <div className="border-2 border-plum/40 relative rounded-md px-4 py-3">
            <ImportHero
              onImport={handleImport}
              onCancel={cancelImport}
              isLoading={isImporting}
              hasExistingData={hasExistingData}
              error={importError}
              onClearError={clearError}
              progress={progress}
              elapsedSeconds={elapsedSeconds}
              sourceUrl={brandKit.business?.source_url}
            />
            {!isImporting && hasExistingData && (
              <button
                type="button"
                onClick={() => setImportExpanded(false)}
                className="absolute top-2 right-2 text-slate hover:text-ink p-1"
                aria-label="Collapse"
              >
                <ChevronUpIcon className="w-4 h-4" />
              </button>
            )}
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setImportExpanded(true)}
            className="border-2 border-plum/40 flex items-center justify-between w-full text-left rounded-md px-4 py-2.5 group"
          >
            <span className="text-sm text-ink font-medium">Share your website with Blot</span>
            <ChevronDownIcon className="w-4 h-4 text-slate group-hover:text-ink shrink-0" />
          </button>
        )}
      </div>

      <div className="px-4 @min-[480px]:px-8 flex items-center gap-5 mb-6 overflow-x-auto">
        {TABS.map((tab) => (
          <button
            key={tab.key}
            onClick={() => setActiveTab(tab.key)}
            className={`text-sm transition-colors pb-1.5 border-b-2 -mb-px ${
              activeTab === tab.key
                ? "text-ink font-semibold border-ink"
                : "font-medium text-slate hover:text-ink border-transparent"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="pb-12">
        {showSkeleton ? (
          <div className="px-4 @min-[480px]:px-8">
            <BrandKitSkeleton />
          </div>
        ) : (
          <div className="px-4 @min-[480px]:px-8">
            {activeTab === "business" && <BusinessTab brandKit={brandKit} />}
            {activeTab === "brand" && <BrandTab brandKit={brandKit} />}
            {activeTab === "images" && <ImagesSection />}
            {activeTab === "voice" && <VoiceTab brandKit={brandKit} />}
            {activeTab === "avatar" && <AvatarTab brandKit={brandKit} />}
            {activeTab === "audience" && <AudienceTab />}
          </div>
        )}
      </div>

      <div className="mt-auto sticky bottom-0 left-0 right-0 py-2 text-center text-sm bg-paper/90 backdrop-blur-sm border-t border-silver/10">
        <span className={`inline-flex items-center gap-2 ${brandKit.saveStatus === "error" ? "text-apricot" : "text-slate"}`}>
          {brandKit.saveStatus === "saving" && (
            <>
              <span className="w-3 h-3 border border-slate/40 border-t-transparent rounded-full animate-spin shrink-0" />
              <span className="animate-pulse">Saving...</span>
            </>
          )}
          {brandKit.saveStatus === "saved" && "Saved"}
          {brandKit.saveStatus === "error" && "Error saving"}
        </span>
      </div>
    </div>
  );
}
