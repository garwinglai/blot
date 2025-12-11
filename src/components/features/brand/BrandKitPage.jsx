"use client";

import { useState, useEffect } from "react";
import { SideNavLayout } from "@/components/features/platform";
import { useBrandKit } from "@/hooks";
import { BrandColorsSection } from "./BrandColorsSection";
import { TypographySection } from "./TypographySection";
import { BrandVoiceSection } from "./BrandVoiceSection";

// Google Fonts URL for typography style chip previews (12 fonts for 4x3 grid)
const TYPOGRAPHY_PREVIEW_FONTS_URL =
  "https://fonts.googleapis.com/css2?family=Playfair+Display&family=Inter&family=Montserrat&family=Cormorant+Garamond&family=Oswald&family=Quicksand&family=Fredoka&family=Cormorant&family=JetBrains+Mono&family=Caveat&family=Bebas+Neue&family=Nunito&display=swap";

export default function BrandKitPage() {
  const [activeSection, setActiveSection] = useState("colors");
  const brandKit = useBrandKit();

  // Load Google Fonts for typography preview chips
  useEffect(() => {
    const link = document.createElement("link");
    link.href = TYPOGRAPHY_PREVIEW_FONTS_URL;
    link.rel = "stylesheet";
    document.head.appendChild(link);
    return () => {
      document.head.removeChild(link);
    };
  }, []);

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
          <p className="text-apricot">Failed to load brand kit. Please try again.</p>
        </div>
      ) : (
        <div className="space-y-8">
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
                <span className="text-apricot">Failed to save</span>
              )}
            </p>
          </div>
        </div>
      )}
    </SideNavLayout>
  );
}
