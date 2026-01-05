"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import { SideNavLayout } from "@/components/layout";
import { ErrorMessage } from "@/components/ui";
import { useBrandKit } from "@/hooks";
import { ImportHero } from "./ImportHero";
import { useImportBrand } from "./BrandKitPage/useImportBrand";

// Lazy load sections - only load what's needed
const BrandColorsSection = dynamic(
  () => import("./BrandColorsSection").then((m) => m.BrandColorsSection),
  { loading: () => <div className="py-8 text-slate">Loading...</div> }
);
const TypographySection = dynamic(
  () => import("./TypographySection").then((m) => m.TypographySection),
  { loading: () => <div className="py-8 text-slate">Loading...</div> }
);
const BrandVoiceSection = dynamic(
  () => import("./BrandVoiceSection").then((m) => m.BrandVoiceSection),
  { loading: () => <div className="py-8 text-slate">Loading...</div> }
);

export default function BrandKitPage() {
  const [activeSection, setActiveSection] = useState("colors");
  const brandKit = useBrandKit();
  const { handleImport, isImporting } = useImportBrand(brandKit);

  // Build nav items with "To Add" badges (only after loading)
  const isLoaded = !brandKit.loading;
  const navItems = [
    {
      label: "Colors",
      section: "colors",
      onClick: () => setActiveSection("colors"),
      badge: isLoaded && brandKit.colors?.length === 0 ? "To Add" : null,
    },
    {
      label: "Typography",
      section: "typography",
      onClick: () => setActiveSection("typography"),
      badge: isLoaded && (!brandKit.typography?.values?.length && !brandKit.typography?.length) ? "To Add" : null,
    },
    {
      label: "Voice",
      section: "voice",
      onClick: () => setActiveSection("voice"),
      badge: isLoaded && brandKit.voice?.length === 0 ? "To Add" : null,
    },
  ];

  return (
    <SideNavLayout
      title="Brand Kit"
      navItems={navItems}
      activeSection={activeSection}
    >
      {brandKit.loading ? (
        <div className="py-8">
          <p className="text-slate">Loading...</p>
        </div>
      ) : brandKit.error ? (
        <div className="py-8">
          <ErrorMessage message="Failed to load brand kit. Please try again." />
        </div>
      ) : (
        <div className="space-y-8">
          {/* Import Hero */}
          <ImportHero onImport={handleImport} isLoading={isImporting} />

          {/* Colors Section */}
          {activeSection === "colors" && (
            <>
              <header>
                <h2 className="text-lg font-medium text-ink">Brand in color.</h2>
                <p className="text-sm text-slate">
                  Choose up to 5 colors that represent your brand
                </p>
                <p className="text-sm text-slate mt-1 mb-6">
                  You can always reference them specifically in chat with <code className="text-xs text-plum bg-silver/40 px-1.5 py-0.5 rounded">#Colors</code>
                </p>
              </header>
              <BrandColorsSection
                colors={brandKit.colors}
                onUpdate={brandKit.updateColors}
              />
            </>
          )}

          {/* Typography Section */}
          {activeSection === "typography" && (
            <>
              <header>
                <h2 className="text-lg font-medium text-ink">Set the tone.</h2>
                <p className="text-sm text-slate">
                  What typographic styles resonate with your brand?
                </p>
                <p className="text-sm text-slate mt-1 mb-6">
                  You can always reference them specifically in chat with <code className="text-xs text-plum bg-silver/40 px-1.5 py-0.5 rounded">#Typography</code>
                </p>
              </header>
              <TypographySection
                selected={brandKit.typography}
                onUpdate={brandKit.updateTypography}
              />
            </>
          )}

          {/* Voice Section */}
          {activeSection === "voice" && (
            <>
              <header>
                <h2 className="text-lg font-medium text-ink">Find your words.</h2>
                <p className="text-sm text-slate">
                  Where does your brand sit on each spectrum?
                </p>
                <p className="text-sm text-slate mt-1 mb-6">
                  You can always reference them specifically in chat with <code className="text-xs text-plum bg-silver/40 px-1.5 py-0.5 rounded">#Voice</code>
                </p>
              </header>
              <BrandVoiceSection
                selected={brandKit.voice}
                onUpdate={brandKit.updateVoice}
              />
            </>
          )}

          {/* Auto-save status */}
          <div className="pt-6 border-t border-silver/30">
            <p className="text-sm text-slate/60">
              {brandKit.saveStatus === "saving" && "Saving..."}
              {brandKit.saveStatus === "saved" && "Saved"}
              {brandKit.saveStatus === "error" && (
                <ErrorMessage message="Failed to save" />
              )}
            </p>
          </div>
        </div>
      )}
    </SideNavLayout>
  );
}
