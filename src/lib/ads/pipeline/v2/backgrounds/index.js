/**
 * Background Class System
 *
 * Every ad background falls into exactly one of these five classes.
 * No "other" or "custom" escape hatch.
 */

import { createFlatColor } from "./flat";
import { createGradient } from "./gradients";
import { createStudioShadow } from "./studioShadow";
import { createSurfaceBackground } from "./surfaces";

/** @enum {string} */
export const BG_CLASS = {
  FLAT_COLOR:     "FLAT_COLOR",
  GRADIENT:       "GRADIENT",
  SURFACE_PHOTO:  "SURFACE_PHOTO",
  STUDIO_SHADOW:  "STUDIO_SHADOW",
  LIFESTYLE_CROP: "LIFESTYLE_CROP",
};

/**
 * Resolve a background config into a Sharp buffer.
 *
 * @param {{ bgClass: string, bgConfig: Object, canvas: { width: number, height: number } }} opts
 * @returns {Promise<Buffer>} PNG buffer at canvas dimensions
 */
export async function resolveBackground({ bgClass, bgConfig, canvas }) {
  const { width, height } = canvas;

  switch (bgClass) {
    case BG_CLASS.FLAT_COLOR:
      return createFlatColor({ color: bgConfig.color, width, height });

    case BG_CLASS.GRADIENT:
      return createGradient({
        color1: bgConfig.color1,
        color2: bgConfig.color2,
        angle: bgConfig.angle ?? 180,
        width,
        height,
      });

    case BG_CLASS.SURFACE_PHOTO:
      return createSurfaceBackground({ surfaceKey: bgConfig.surfaceKey, width, height });

    case BG_CLASS.STUDIO_SHADOW:
      return createStudioShadow({
        baseColor: bgConfig.color || "#f5f5f5",
        spotlightColor: bgConfig.spotlightColor || "#ffffff",
        width,
        height,
      });

    case BG_CLASS.LIFESTYLE_CROP:
      // Handled externally — the product image IS the background.
      // Return a transparent placeholder; the assembly step fills it.
      return createFlatColor({ color: "#000000", width, height });

    default:
      console.warn(`[Backgrounds] Unknown class "${bgClass}", falling back to FLAT_COLOR`);
      return createFlatColor({ color: bgConfig.color || "#f5f5f5", width, height });
  }
}
