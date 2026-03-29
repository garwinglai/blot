/**
 * Normalize a Canva brand kit into a standard shape for Blot.
 * Extracts colors (primary/secondary) and font names.
 */
export function normalizeBrandKit(kit) {
  const rawColors = kit.brand_colors?.flatMap((group) => group.colors || []) || [];
  const hexColors = rawColors.map((c) => c.hex_string || c.color).filter(Boolean);

  const colors = hexColors.length > 0
    ? {
        primary: [{ hex: hexColors[0] }],
        secondary: hexColors[1] ? [{ hex: hexColors[1] }] : [null],
      }
    : null;

  const fonts = kit.brand_fonts
    ?.flatMap((group) => group.fonts || [])
    .map((f) => f.name || f.family)
    .filter(Boolean) || [];

  return { colors, fonts };
}
