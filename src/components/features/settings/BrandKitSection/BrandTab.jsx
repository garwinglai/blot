"use client";

import { ScrapeGapsBanner } from "../../brand/ScrapeGapsBanner";
import { LogoSection } from "../../brand/LogoSection";
import { BrandColorsSection } from "../../brand/BrandColorsSection";
import { TypographySection } from "../../brand/TypographySection";
import { BrandVoiceSection } from "../../brand/BrandVoiceSection";
import { MessagingSection } from "../../brand/MessagingSection";
import { LockToggle, lockPropsFor } from "../../brand/LockToggle";
import LockableHeading from "./LockableHeading";

const DIVIDER = "mt-8 pt-8 border-t border-silver/30";

export default function BrandTab({ brandKit, scrapeGaps = null }) {
  const wordsLock = lockPropsFor(brandKit, "words_to_avoid", "Words to Avoid");

  return (
    <>
      <ScrapeGapsBanner gaps={scrapeGaps} scope="brand" />

      <div>
        <LockableHeading brandKit={brandKit} field="logo" title="Your Logo" lockLabel="Logo" />
        <LogoSection />
      </div>

      <div className={DIVIDER}>
        <LockableHeading brandKit={brandKit} field="brand_colors" title="Your Colours" lockLabel="Colours" />
        <BrandColorsSection colors={brandKit.colors} onUpdate={brandKit.updateColors} />
      </div>

      <div className={DIVIDER}>
        <LockableHeading brandKit={brandKit} field="typography_styles" title="Your Typography" lockLabel="Typography" />
        <TypographySection selected={brandKit.typography} onUpdate={brandKit.updateTypography} />
      </div>

      <div className={DIVIDER}>
        <LockableHeading brandKit={brandKit} field="brand_voice" title="Your Voice" lockLabel="Voice" />
        <BrandVoiceSection selected={brandKit.voice} onUpdate={brandKit.updateVoice} />
      </div>

      <div className={DIVIDER}>
        <MessagingSection
          wordsToAvoid={brandKit.wordsToAvoid}
          onUpdateWordsToAvoid={brandKit.updateWordsToAvoid}
          action={wordsLock && <LockToggle {...wordsLock} />}
        />
      </div>
    </>
  );
}
