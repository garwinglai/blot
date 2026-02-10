/**
 * SURFACE_PHOTO background — pre-approved texture library.
 *
 * Ships ~20 curated surfaces. The LLM picks a surface key; code loads it.
 * Phase 5 populates the actual assets. For now, falls back to a flat color
 * approximation.
 */

import sharp from "sharp";
import { createFlatColor } from "./flat";

/**
 * Surface registry — keys and approximate fallback colors.
 * In Phase 5 each entry will also have a `url` pointing to a real photo.
 */
export const SURFACES = {
  white_marble:  { label: "White Marble",   fallback: "#e8e4e0" },
  dark_marble:   { label: "Dark Marble",    fallback: "#2c2c2c" },
  light_wood:    { label: "Light Wood",     fallback: "#d4b896" },
  dark_wood:     { label: "Dark Wood",      fallback: "#5c3d2e" },
  concrete:      { label: "Concrete",       fallback: "#b0b0b0" },
  linen:         { label: "Linen",          fallback: "#f0ebe3" },
  canvas:        { label: "Canvas",         fallback: "#f5f0e8" },
  kraft_paper:   { label: "Kraft Paper",    fallback: "#c8a882" },
  slate:         { label: "Slate",          fallback: "#6b7c8d" },
  terracotta:    { label: "Terracotta",     fallback: "#c67a52" },
  blush_fabric:  { label: "Blush Fabric",   fallback: "#e8cfc0" },
  sage_green:    { label: "Sage Green",     fallback: "#b5c4b1" },
  navy_felt:     { label: "Navy Felt",      fallback: "#2a3a5c" },
  sand:          { label: "Sand",           fallback: "#ddd0b5" },
  white_paper:   { label: "White Paper",    fallback: "#fafafa" },
  charcoal:      { label: "Charcoal",       fallback: "#3a3a3a" },
  rose_gold:     { label: "Rose Gold",      fallback: "#c9a0a0" },
  dusty_blue:    { label: "Dusty Blue",     fallback: "#9aadbd" },
  cream:         { label: "Cream",          fallback: "#fdf6ec" },
  black_stone:   { label: "Black Stone",    fallback: "#1a1a1a" },
};

/** All surface keys */
export const SURFACE_KEYS = Object.keys(SURFACES);

/**
 * Create a surface background buffer.
 *
 * If the surface entry has a `url` (Supabase storage / public URL),
 * it loads the real texture and resizes to fill the canvas.
 * Otherwise falls back to the solid color approximation.
 *
 * @param {{ surfaceKey: string, width: number, height: number }} opts
 * @returns {Promise<Buffer>}
 */
export async function createSurfaceBackground({ surfaceKey, width, height }) {
  const surface = SURFACES[surfaceKey];
  if (!surface) {
    console.warn(`[Surfaces] Unknown surface "${surfaceKey}", using white_paper`);
    return createFlatColor({ color: SURFACES.white_paper.fallback, width, height });
  }

  // If a real texture URL is available, load and resize it
  if (surface.url) {
    try {
      const res = await fetch(surface.url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const ab = await res.arrayBuffer();
      return sharp(Buffer.from(ab))
        .resize(width, height, { fit: "cover", position: "center" })
        .png()
        .toBuffer();
    } catch (err) {
      console.warn(`[Surfaces] Failed to load "${surfaceKey}" texture, using fallback color:`, err.message);
    }
  }

  // Fallback: solid color approximation
  return createFlatColor({ color: surface.fallback, width, height });
}
