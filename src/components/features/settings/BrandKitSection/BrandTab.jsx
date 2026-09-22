"use client";

import { ScrapeGapsBanner } from "../../brand/ScrapeGapsBanner";
import { LogoSection } from "../../brand/LogoSection";
import { BrandColorsSection } from "../../brand/BrandColorsSection";
import { TypographySection } from "../../brand/TypographySection";
import { BrandVoiceSection } from "../../brand/BrandVoiceSection";
import { MessagingSection } from "../../brand/MessagingSection";

export default function BrandTab({ brandKit, scrapeGaps = null }) {
  return (
    <>
      <ScrapeGapsBanner gaps={scrapeGaps} scope="brand" />

      <div>
        <h2 className="text-lg font-medium text-ink mb-4">Your Logo</h2>
        <LogoSection />
      </div>

      <div className="mt-8 pt-8 border-t border-silver/30">
        <h2 className="text-lg font-medium text-ink mb-4">Your Colours</h2>
        <BrandColorsSection colors={brandKit.colors} onUpdate={brandKit.updateColors} />
      </div>

      <div className="mt-8 pt-8 border-t border-silver/30">
        <h2 className="text-lg font-medium text-ink mb-4">Your Typography</h2>
        <TypographySection selected={brandKit.typography} onUpdate={brandKit.updateTypography} />
      </div>

      <div className="mt-8 pt-8 border-t border-silver/30">
        <h2 className="text-lg font-medium text-ink mb-4">Your Voice</h2>
        <BrandVoiceSection selected={brandKit.voice} onUpdate={brandKit.updateVoice} />
      </div>

      <div className="mt-8 pt-8 border-t border-silver/30">
        <MessagingSection wordsToAvoid={brandKit.wordsToAvoid} onUpdateWordsToAvoid={brandKit.updateWordsToAvoid} />
      </div>
    </>
  );
}
