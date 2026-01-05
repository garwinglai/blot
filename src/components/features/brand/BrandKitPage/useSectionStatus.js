/**
 * Hook to calculate completion status for each Brand Kit section
 * Returns: { business: "todo"|"partial"|"complete", visual: ..., voice: ... }
 */
export function useSectionStatus(brandKit) {
  const { business, colors, typography, styleTags, voice } = brandKit;

  // Business: Complete if name + industry filled
  const businessStatus =
    business?.business_name && business?.industry
      ? "complete"
      : business?.business_name || business?.industry
        ? "partial"
        : "todo";

  // Visual: Complete if 2+ colors AND (1+ typography OR style tags)
  const hasColors = colors?.length >= 2;
  // Typography can be { mode, values } object or plain array
  const typographyValues = typography?.values || typography;
  const hasTypography = Array.isArray(typographyValues) && typographyValues.length >= 1;
  const hasStyleTags = styleTags?.length > 0;
  const visualStatus =
    hasColors && (hasTypography || hasStyleTags)
      ? "complete"
      : colors?.length > 0 || hasTypography || hasStyleTags
        ? "partial"
        : "todo";

  // Voice: Complete if 3+ voice selections
  const voiceStatus =
    voice?.length >= 3 ? "complete" : voice?.length > 0 ? "partial" : "todo";

  return { business: businessStatus, visual: visualStatus, voice: voiceStatus };
}
