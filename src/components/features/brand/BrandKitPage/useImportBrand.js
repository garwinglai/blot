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

      // If a logo was saved, invalidate assets cache so it appears on the Assets page
      if (data.logo) {
        mutate("assets");
      }
    } catch (error) {
      console.error("Import failed:", error);
    } finally {
      setIsImporting(false);
    }
  };

  return { handleImport, isImporting };
}

function applyImportedData(data, brandKit) {
  if (data.business_name || data.industry || data.business_description) {
    brandKit.updateBusiness({
      ...brandKit.business,
      business_name: data.business_name || brandKit.business?.business_name,
      industry: data.industry || brandKit.business?.industry,
      business_description: data.business_description || brandKit.business?.business_description,
      target_audience: data.target_audience || brandKit.business?.target_audience,
    });
  }

  // Handle colors array from AI analysis
  if (Array.isArray(data.colors) && data.colors.length) {
    const names = ["Primary", "Secondary", "Accent", "Background", "Text"];
    const colorsArray = data.colors.map((hex, i) => ({
      hex,
      name: names[i] || `Color ${i + 1}`,
    }));
    brandKit.updateColors(colorsArray);
  }

  // Visual style
  if (data.visual_style_tags?.length) brandKit.updateVisualStyleTags(data.visual_style_tags);

  // Typography hints (convert to {mode, values} format)
  // AI returns: ["Serif", "Modern", "Elegant"]
  // Component expects: { mode: "styles", values: ["Serif", "Modern", "Elegant"] }
  if (data.typography_hints?.length) {
    brandKit.updateTypography({ mode: "styles", values: data.typography_hints });
  }

  // Messaging
  if (data.tagline) brandKit.updateTagline(data.tagline);
  if (data.value_props?.length) brandKit.updateValueProps(data.value_props);
  if (data.words_to_avoid?.length) brandKit.updateWordsToAvoid(data.words_to_avoid);

  // Voice (convert object to flat array of selected values)
  // AI returns: {"Energy": "Calm", "Formality": "Professional", ...}
  // Component expects: ["Calm", "Professional", ...]
  if (data.voice && Object.keys(data.voice).length) {
    const voiceValues = Object.values(data.voice);
    brandKit.updateVoice(voiceValues);
  }
}
