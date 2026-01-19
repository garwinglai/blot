import { useState } from "react";
import { mutate } from "swr";

/**
 * Hook for handling brand import from URL
 */
export function useImportBrand(brandKit) {
  const [isImporting, setIsImporting] = useState(false);

  const handleImport = async (url) => {
    setIsImporting(true);
    try {
      const response = await fetch("/api/brand-kit/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url }),
      });

      if (!response.ok) {
        throw new Error(`Import failed: ${response.status}`);
      }

      const data = await response.json();
      if (data.analysis) {
        applyImportedData(data.analysis, brandKit);
      }

      // Invalidate caches to refresh UI
      // - brand-kit: refresh brand kit display
      // - assets: refresh assets page (logo + product images)
      // Always mutate both caches to ensure UI updates immediately
      mutate("brand-kit");
      mutate("assets");

      // Log import summary for debugging
      console.log(`[Brand Import Success]
        - Pages analyzed: ${data.pagesAnalyzed || 1}
        - Logo: ${data.logo ? "✓" : "✗"}
        - Product images: ${data.productImages?.length || 0}
        - Photography style: ${data.photography_style || "none"}
        - Business type: ${data.business_type || "unknown"}
      `);

      return data;
    } catch (error) {
      console.error("Import failed:", error);
    } finally {
      setIsImporting(false);
    }
  };

  return { handleImport, isImporting };
}

function applyImportedData(data, brandKit) {
  // Business context
  if (data.business_name || data.industry || data.business_description) {
    brandKit.updateBusiness({
      ...brandKit.business,
      business_name: data.business_name || brandKit.business?.business_name,
      industry: data.industry || brandKit.business?.industry,
      business_description: data.business_description || brandKit.business?.business_description,
      target_audience: data.target_audience || brandKit.business?.target_audience,
    });
  }

  // Colors - AI returns [PRIMARY, SECONDARY] hex codes
  // Convert to { primary: [{ hex }], secondary: [{ hex }] } format
  if (Array.isArray(data.colors) && data.colors.length) {
    brandKit.updateColors({
      primary: data.colors[0] ? [{ hex: data.colors[0] }] : [null],
      secondary: data.colors[1] ? [{ hex: data.colors[1] }] : [null],
    });
  }

  // Typography hints - convert to {mode, values} format
  // AI returns: ["Serif", "Modern", "Bold"]
  // Component expects: { mode: "styles", values: ["Serif", "Modern", "Bold"] }
  if (data.typography_hints?.length) {
    brandKit.updateTypography({ mode: "styles", values: data.typography_hints });
  }

  // Tagline
  if (data.tagline) {
    brandKit.updateTagline(data.tagline);
  }

  // Value propositions
  if (data.value_props?.length) {
    brandKit.updateValueProps(data.value_props);
  }

  // Words to avoid
  if (data.words_to_avoid?.length) {
    brandKit.updateWordsToAvoid(data.words_to_avoid);
  }

  // Voice - convert object to flat array of selected values
  // AI returns: {"Energy": "Calm", "Formality": "Professional", ...}
  // Component expects: ["Calm", "Professional", ...]
  if (data.voice && Object.keys(data.voice).length) {
    const voiceValues = Object.values(data.voice);
    brandKit.updateVoice(voiceValues);
  }
}
