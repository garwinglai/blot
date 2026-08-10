/**
 * Render every ad template to a real PNG so they can be LOOKED AT.
 *
 * Not a unit test — a dev tool, skipped by default because it launches Chrome
 * and takes seconds per frame. The rest of the suite asserts structure (no
 * gradients, no fabricated endorsements, renders without a product), which
 * catches regressions but cannot tell you whether an ad is any good. Only eyes
 * do that, and the composition problems in this set were invisible until the
 * pixels existed.
 *
 *   RENDER_PREVIEW=1 npx vitest run src/services/creative/__tests__/renderPreview.test.js
 *   open /tmp/blot-templates
 *
 * Renders each template twice: with a product photo and without. The productless
 * column is the one that matters most — it is the case the whole feature exists
 * for, and the case the old templates filled with a purple placeholder.
 */

import { describe, it, expect, afterAll } from "vitest";
import { mkdirSync, writeFileSync } from "fs";
import { TEMPLATES } from "@/components/features/ads/templates";
import { renderCheckedAd } from "../renderAdFromSpec";
import { deriveBrandColors, deriveTypography } from "../templateRegistry";
import { closeBrowser } from "../browserPool";

const ENABLED = process.env.RENDER_PREVIEW === "1";
const OUT_DIR = "/tmp/blot-templates";

const BRAND_KIT = {
  colors: [
    { role: "primary", hex: "#0F62FE" },
    { role: "secondary", hex: "#FFFFFF" },
    { role: "accent", hex: "#0F62FE" },
  ],
  typography: [{ role: "heading", family: "Inter" }, { role: "body", family: "Inter" }],
};

const COPY = {
  headline: "Cut onboarding from two weeks to one day",
  hookText: "Your team is drowning in setup calls",
  supportingText: "40% fewer support tickets, Live in a day, No migration",
  ctaText: "Book a demo",
};

// A real remote image so the with-product column exercises the actual <img> path.
const PRODUCT_URL = "https://picsum.photos/seed/blotproduct/1200/1200";

describe.skipIf(!ENABLED)("template preview", () => {
  afterAll(async () => { await closeBrowser(); });

  it("renders every template with and without a product image", async () => {
    mkdirSync(OUT_DIR, { recursive: true });
    const failures = [];

    for (const key of Object.keys(TEMPLATES)) {
      for (const [label, productImageUrl] of [["noproduct", null], ["product", PRODUCT_URL]]) {
        const out = await renderCheckedAd({
          templateKey: key,
          ...COPY,
          productImageUrl,
          logoUrl: null,
          // Only the real-review path gets attribution, so the preview shows
          // both states rather than implying every render carries stars.
          ...(label === "product" ? { reviewRating: 4.8, reviewAuthor: "Dana R." } : {}),
          brandColors: deriveBrandColors(BRAND_KIT),
          typography: deriveTypography(BRAND_KIT),
          dimensions: { width: 1080, height: 1350 },
          aspectRatio: "4:5",
        });
        if (!out.ok) { failures.push(`${key}/${label}: ${out.error}`); continue; }
        writeFileSync(`${OUT_DIR}/${key}__${label}.png`, out.buffer);
      }
    }

    console.log(`\nWrote ${Object.keys(TEMPLATES).length * 2} previews to ${OUT_DIR}\n  open ${OUT_DIR}\n`);
    expect(failures).toEqual([]);
  }, 300000);
});
