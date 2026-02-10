/**
 * V2 Pipeline Smoke Test
 *
 * GET /api/ads/v2/test
 *
 * Generates a complete ad with hardcoded spec — zero AI calls.
 * Returns the PNG image directly.
 */

import { TEMPLATES } from "@/lib/ads/pipeline/v2/templates";
import { assembleCreative } from "@/lib/ads/pipeline/v2/assembly";
import { CANVAS_FORMATS } from "@/lib/ads/pipeline/v2/config";

export const dynamic = "force-dynamic";

export async function GET() {
  const canvas = CANVAS_FORMATS.square;

  const spec = {
    templateId: "hero_center_text_split",
    template: TEMPLATES.hero_center_text_split,
    bgClass: "GRADIENT",
    bgConfig: {
      color1: "#1a1a2e",
      color2: "#16213e",
      angle: 180,
    },
    copy: {
      headline: {
        text: "Sleep Like Royalty",
        color: "#FFFFFF",
        emphasisWord: "Royalty",
        emphasisColor: "#e8a87c",
      },
      subhead: {
        text: "Premium pet beds crafted for comfort",
        color: "rgba(255,255,255,0.85)",
      },
    },
    productImageUrl: null,
    productType: "transparent",
    productBuffer: null,
    logoUrl: null,
    logoBuffer: null,
    fonts: {
      headline: "Montserrat",
      subhead: "Inter",
    },
  };

  try {
    const start = Date.now();
    const { buffer } = await assembleCreative(spec, canvas);
    const elapsed = Date.now() - start;

    console.log(`[V2 Test] Generated in ${elapsed}ms, ${(buffer.length / 1024).toFixed(0)} KB`);

    return new Response(buffer, {
      headers: {
        "Content-Type": "image/png",
        "X-Generation-Time-Ms": String(elapsed),
      },
    });
  } catch (err) {
    console.error("[V2 Test] Failed:", err);
    return Response.json({ error: err.message }, { status: 500 });
  }
}
