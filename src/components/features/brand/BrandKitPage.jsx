"use client";

import { useState } from "react";
import { SideNavLayout } from "@/components/features/platform";
import { useBrandKit } from "@/hooks";
import { BrandColorsSection } from "./BrandColorsSection";
import { TypographySection } from "./TypographySection";
import { BrandVoiceSection } from "./BrandVoiceSection";

export default function BrandKitPage() {
  const [activeSection, setActiveSection] = useState("colors");
  const brandKit = useBrandKit();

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
      badge: isLoaded && brandKit.typography?.length === 0 ? "To Add" : null,
    },
    {
      label: "Voice",
      section: "voice",
      onClick: () => setActiveSection("voice"),
      badge: isLoaded && brandKit.voice?.length === 0 ? "To Add" : null,
    },
  ];

  const voiceCount = brandKit.voice?.length || 0;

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
          <p className="text-apricot">Failed to load brand kit. Please try again.</p>
        </div>
      ) : (
        <div className="space-y-8">
          {/* Colors Section */}
          {activeSection === "colors" && (
            <>
              <header>
                <h2 className="text-lg font-medium text-ink">Paint your palette.</h2>
                <p className="text-sm text-slate">
                  Choose up to 5 colors that represent your brand.
                </p>
                <p className="text-sm text-slate mt-1 mb-6">
                  You can always reference them specifically in chat with <code className="text-xs text-plum bg-plum/10 px-1.5 py-0.5 rounded">#Colors</code>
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
                  You can always reference them specifically in chat with <code className="text-xs text-plum bg-plum/10 px-1.5 py-0.5 rounded">#Typography</code>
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
                  How does your brand communicate? Pick up to 5 voice descriptors.
                </p>
                <p className="text-sm text-slate mt-1 mb-6">
                  You can always reference them specifically in chat with <code className="text-xs text-plum bg-plum/10 px-1.5 py-0.5 rounded">#Voice</code>
                  {voiceCount > 0 && (
                    <span className="text-slate/70 ml-2">({voiceCount}/5 selected)</span>
                  )}
                </p>
              </header>
              <BrandVoiceSection
                selected={brandKit.voice}
                onUpdate={brandKit.updateVoice}
              />
            </>
          )}

          {/* Save area */}
          <div className="pt-6 border-t border-silver/30">
            <div className="flex items-center gap-4">
              <button
                onClick={brandKit.save}
                disabled={!brandKit.hasChanges || brandKit.saving}
                className={`
                  px-6 py-2 rounded-md text-sm font-medium transition-all
                  ${brandKit.hasChanges
                    ? "bg-plum text-paper hover:bg-plum/90"
                    : "bg-silver/30 text-slate cursor-not-allowed"
                  }
                `}
              >
                {brandKit.saving ? "Saving..." : "Save changes"}
              </button>

              {brandKit.hasChanges && !brandKit.saving && (
                <button
                  onClick={brandKit.discard}
                  className="text-sm text-slate hover:text-ink transition-colors"
                >
                  Discard
                </button>
              )}

            </div>
          </div>
        </div>
      )}
    </SideNavLayout>
  );
}
