"use client";

import { useState, useEffect } from "react";
import dynamic from "next/dynamic";

import { useBrandKit, useShopifyConnectPrompt } from "@/hooks";
import { ImportHero } from "../../brand/ImportHero";
import { ShopifyConnectBanner } from "../../brand/ShopifyConnectBanner";
import { useImportBrand } from "./useImportBrand";
import BrandInfoTab from "./BrandInfoTab";
import IndustryInfoTab from "./IndustryInfoTab";
import BrandKitSkeleton from "./BrandKitSkeleton";

const SectionFallback = ({ rows = 3 }) => (
  <div className="space-y-2">
    {Array.from({ length: rows }).map((_, i) => (
      <div
        key={i}
        className="h-3 bg-silver/40 rounded animate-pulse"
        style={{ width: `${90 - i * 12}%` }}
      />
    ))}
  </div>
);

const BrandColorsSection = dynamic(
  () => import("../../brand/BrandColorsSection").then((m) => m.BrandColorsSection),
  {
    loading: () => (
      <div className="flex flex-wrap gap-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="bg-silver/30 rounded-full w-12 h-12 animate-pulse" />
        ))}
      </div>
    ),
  }
);
const TypographySection = dynamic(
  () => import("../../brand/TypographySection").then((m) => m.TypographySection),
  { loading: () => <SectionFallback rows={2} /> }
);
const BrandVoiceSection = dynamic(
  () => import("../../brand/BrandVoiceSection").then((m) => m.BrandVoiceSection),
  { loading: () => <SectionFallback rows={3} /> }
);

export function BrandKitSection({ initialTab = "brand" }) {
  const brandKit = useBrandKit();
  const { handleImport, isImporting, importError, progress, elapsedSeconds, clearError } = useImportBrand(brandKit);
  const [activeTab, setActiveTab] = useState(initialTab);

  // Sync activeTab when initialTab arrives via deep-link (panelData populates
  // after mount, so the initial useState above sees the default).
  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);
  const shopifyPrompt = useShopifyConnectPrompt(
    isImporting ? null : brandKit.business?.source_url || null
  );

  const hasExistingData = Boolean(
    brandKit.business?.business_name ||
    brandKit.colors?.primary?.[0]?.hex ||
    brandKit.colors?.secondary?.[0]?.hex
  );

  if (brandKit.error) {
    return <p className="text-red-500 py-8">Failed to load brand kit.</p>;
  }

  const showSkeleton = brandKit.loading || isImporting;

  return (
    <div className="relative flex flex-col min-h-full px-1">
      {/* Tabs as title */}
      <div className="sticky top-0 z-10 -mx-1 px-1 pt-2 pb-3 mb-3 flex justify-start gap-4 bg-paper/90 backdrop-blur-sm shadow-[0_6px_10px_-8px_rgba(0,0,0,0.12)]">
        {[
          { key: "brand", label: "Brand Kit" },
          { key: "industry", label: "Industry Info" },
        ].map((tab) => (
          <button
            key={tab.key}
            onClick={() => setActiveTab(tab.key)}
            className={`text-lg pb-1 transition-colors ${
              activeTab === tab.key
                ? "nav-glow-text font-semibold"
                : "font-medium text-slate hover:text-ink"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {activeTab === "brand" ? (
        <div className="pb-12">
          <div className="space-y-2 p-8 mb-6 border-b border-silver/20">
            <ImportHero
              onImport={handleImport}
              isLoading={isImporting}
              hasExistingData={hasExistingData}
              error={importError}
              onClearError={clearError}
              progress={progress}
              elapsedSeconds={elapsedSeconds}
              sourceUrl={brandKit.business?.source_url}
              lastScrapedAt={brandKit.business?.last_scraped_at}
            />

            {shopifyPrompt.show && (
              <ShopifyConnectBanner
                mismatch={shopifyPrompt.mismatch}
                connectedShop={shopifyPrompt.connectedShop}
                detectedShop={shopifyPrompt.detectedShop}
              />
            )}
          </div>

          {showSkeleton ? (
            <BrandKitSkeleton />
          ) : (
            <>
              <div>
                <BrandInfoTab brandKit={brandKit} />
              </div>

              <div className="flex justify-center my-10"><div className="w-8 border-t border-silver/20" /></div>

              <div>
                <h2 className="text-lg font-medium text-ink mb-4">Your Colours</h2>
                <BrandColorsSection colors={brandKit.colors} onUpdate={brandKit.updateColors} />
              </div>

              <div className="flex justify-center my-10"><div className="w-8 border-t border-silver/20" /></div>

              <div>
                <h2 className="text-lg font-medium text-ink mb-4">Your Typography</h2>
                <TypographySection selected={brandKit.typography} onUpdate={brandKit.updateTypography} />
              </div>

              <div className="flex justify-center my-10"><div className="w-8 border-t border-silver/20" /></div>

              <div>
                <h2 className="text-lg font-medium text-ink mb-4">Your Voice</h2>
                <BrandVoiceSection selected={brandKit.voice} onUpdate={brandKit.updateVoice} />
              </div>
            </>
          )}
        </div>
      ) : showSkeleton ? (
        <div className="pb-12 space-y-3">
          {Array.from({ length: 5 }).map((_, i) => (
            <div
              key={i}
              className="h-4 bg-silver/40 rounded animate-pulse"
              style={{ width: `${95 - i * 10}%` }}
            />
          ))}
        </div>
      ) : (
        <div className="pb-12">
          <IndustryInfoTab
            benchmarks={brandKit.industryBenchmarks}
            fetchedAt={brandKit.benchmarksFetchedAt}
            industryLabel={brandKit.business?.industry}
            aovCents={brandKit.business?.aov_cents_override || brandKit.business?.aov_cents_computed || null}
            marginPercent={brandKit.business?.profit_margin_percent || null}
            aovSource={brandKit.business?.aov_source || null}
            aovSampleSize={brandKit.business?.aov_sample_size || null}
            aovWindowDays={brandKit.business?.aov_window_days || null}
            onBusinessUpdate={(fields) => brandKit.updateBusiness({ ...brandKit.business, ...fields })}
          />
        </div>
      )}

      <div className="mt-auto sticky bottom-0 left-0 right-0 py-2 text-center text-sm bg-paper/90 backdrop-blur-sm border-t border-silver/10">
        <span className={`inline-flex items-center gap-2 ${brandKit.saveStatus === "error" ? "text-apricot" : "text-slate/60"}`}>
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
