"use client";

import { useState } from "react";
import dynamic from "next/dynamic";

import { useBrandKit } from "@/hooks";
import { ImportHero } from "../../brand/ImportHero";
import { useImportBrand } from "./useImportBrand";
import BrandInfoTab from "./BrandInfoTab";
import IndustryInfoTab from "./IndustryInfoTab";

const BrandColorsSection = dynamic(
  () => import("../../brand/BrandColorsSection").then((m) => m.BrandColorsSection),
  { loading: () => <div className="py-4 text-slate">Loading...</div> }
);
const TypographySection = dynamic(
  () => import("../../brand/TypographySection").then((m) => m.TypographySection),
  { loading: () => <div className="py-4 text-slate">Loading...</div> }
);
const BrandVoiceSection = dynamic(
  () => import("../../brand/BrandVoiceSection").then((m) => m.BrandVoiceSection),
  { loading: () => <div className="py-4 text-slate">Loading...</div> }
);

export function BrandKitSection() {
  const brandKit = useBrandKit();
  const { handleImport, isImporting, importError, progress, elapsedSeconds, lastImportDuration, clearError } = useImportBrand(brandKit);
  const [activeTab, setActiveTab] = useState("brand");

  const hasExistingData = Boolean(
    brandKit.business?.business_name ||
    brandKit.colors?.primary?.[0]?.hex ||
    brandKit.colors?.secondary?.[0]?.hex
  );

  if (brandKit.loading) {
    return <p className="text-slate py-8">Loading...</p>;
  }

  if (brandKit.error) {
    return <p className="text-red-500 py-8">Failed to load brand kit.</p>;
  }

  return (
    <div className="pb-16 relative">
      <ImportHero onImport={handleImport} isLoading={isImporting} hasExistingData={hasExistingData} error={importError} onClearError={clearError} progress={progress} elapsedSeconds={elapsedSeconds} lastImportDuration={lastImportDuration} sourceUrl={brandKit.business?.source_url} lastScrapedAt={brandKit.business?.last_scraped_at} />

      {/* Tab row */}
      <div className="flex justify-end gap-4 mt-6 mb-6">
        {["brand", "industry"].map((tab) => (
          <button
            key={tab}
            onClick={() => setActiveTab(tab)}
            className={`text-sm pb-1 transition-colors ${
              activeTab === tab
                ? "nav-glow-text nav-glow-underline"
                : "font-medium text-slate hover:text-ink"
            }`}
          >
            {tab === "brand" ? "Brand Info" : "Industry Info"}
          </button>
        ))}
      </div>

      {activeTab === "brand" ? (
        <div>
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
        </div>
      ) : (
        <div>
          <IndustryInfoTab
            benchmarks={brandKit.industryBenchmarks}
            fetchedAt={brandKit.benchmarksFetchedAt}
            industryLabel={brandKit.business?.industry}
            aovCents={brandKit.business?.aov_cents_override || brandKit.business?.aov_cents_computed || null}
            marginPercent={brandKit.business?.profit_margin_percent || null}
            onBusinessUpdate={(fields) => brandKit.updateBusiness({ ...brandKit.business, ...fields })}
          />
        </div>
      )}

      <div className="sticky bottom-0 left-0 right-0 py-2 text-center text-sm bg-paper/90 backdrop-blur-sm border-t border-silver/10">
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
