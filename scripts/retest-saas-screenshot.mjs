#!/usr/bin/env vite-node
/**
 * retest-saas-screenshot — does a software business now arrive with a REAL product shot?
 *
 * Why this exists: retest-ad-quality hand-builds its context and passes hasProductPhoto:false,
 * so it can never exercise the change that landed 2026-09-09. That change has three parts and
 * every one of them is invisible to a hand-built profile:
 *
 *   1. the URL scorer stops burying /hero and rewards screenshot words, for software only
 *   2. the vision prompt is told a software business's interface IS its product shot
 *   3. one product row for the software itself, with that screenshot attached
 *
 * This runs the real path, against real websites, in two stages: FIND, then USE. Stage one
 * calls scrapeSoftwareProduct exactly as the tutorial route now does. Stage two hands what it
 * found to artDirectAd as a product reference, which is what the widened hasProductImages
 * unlocks — so the picture at the end is a SaaS ad built on a real interface rather than an
 * invented one, which is the entire point of the exercise.
 *
 * ⚠️ IT SPENDS REAL MONEY on the owner's own keys: one Firecrawl page and one vision call per
 * site, plus one image per site at roughly $0.15. Pass --no-images to stop after the brief,
 * which is where stage one is fully answered.
 *
 * ⚠️ NO USAGE METER IS OPEN, deliberately. This is a script, not a request, and there is no
 * account to bill — the router logs an UNMETERED warning and that warning is correct here.
 *
 * Usage:
 *   npx vite-node -c scripts/vite.scripts.config.mjs scripts/retest-saas-screenshot.mjs
 *   npx vite-node -c scripts/vite.scripts.config.mjs scripts/retest-saas-screenshot.mjs -- --no-images
 *
 * Output: scripts/.retest-out/saas/  (manifest.json + one .jpg per site)
 */

import { mkdirSync, writeFileSync } from "fs";
import path from "path";
import { loadEnvConfig } from "@next/env";

// ⚠️ BEFORE ANY APP IMPORT THAT READS A KEY AT MODULE SCOPE.
loadEnvConfig(process.cwd());

const { scrapeSoftwareProduct } = await import("@/services/products/scrapeSoftwareProduct");
const { classifyImages, filterImagesBySize } = await import("@/lib/ai/agents/brand/imageClassification");
const { scrapePage } = await import("@/services/scraping/firecrawl");
const { artDirectAd } = await import("@/lib/ai/agents/blot/creativePhase/generation/artDirectAd");
const { resolveBusinessType } = await import("@/lib/ai/agents/blot/creativePhase/generation/businessTypeRegisters");
// editImage, not generateImage: a reference image is present, which is the whole point,
// and that is the same branch renderCreative takes when imageUrls is non-empty.
const { editImage } = await import("@/services/fal");

const OUT = path.resolve("scripts/.retest-out/saas");
const noImages = process.argv.includes("--no-images");

/**
 * Three real software sites, chosen so a pass is not one site's luck.
 *
 * Blot is the owner's own and the reason the change exists. Linear and PostHog are the two
 * shapes a SaaS marketing page comes in — a single hero screenshot, and a page of feature
 * screenshots — and neither has a storefront API or a /product/ link, which is exactly why
 * scrapeSiteProducts returned nothing for either.
 */
const SITES = [
  {
    key: "blot",
    url: "https://blot.dev",
    business: { name: "Blot", industry: "B2B SaaS platform", description: "An AI creative strategist and media buyer that plans, builds and runs Meta ads", audience: "owner-operators running their own Meta ads" },
    angle: { label: "Ads that run themselves", hook: "Meta ads that run themselves", awareness: "solution_aware" },
    headline: "Meta ads that run themselves",
    cta: "Try Free",
    brand: { colors: { primary: [{ hex: "#795DA5" }], neutral: [{ hex: "#FAFAFA" }] } },
    brandMark: { name: "Blot", hasArtwork: false },
  },
  {
    key: "linear",
    url: "https://linear.app",
    business: { name: "Linear", industry: "B2B SaaS platform", description: "Issue tracking and project planning software for product teams", audience: "product and engineering teams" },
    angle: { label: "The tool that keeps up", hook: "Plan the work. See the work.", awareness: "solution_aware" },
    headline: "Plan the work. See the work.",
    cta: "Get Started",
    brand: { colors: { primary: [{ hex: "#5E6AD2" }], neutral: [{ hex: "#F7F8F8" }] } },
    brandMark: { name: "Linear", hasArtwork: false },
  },
  {
    key: "posthog",
    url: "https://posthog.com",
    business: { name: "PostHog", industry: "B2B SaaS platform", description: "Product analytics, session replay and feature flags for engineering teams", audience: "engineers who own their product metrics" },
    angle: { label: "See what users actually do", hook: "See what users actually do", awareness: "problem_aware" },
    headline: "See what users actually do",
    cta: "Start Free",
    brand: { colors: { primary: [{ hex: "#F54E00" }], neutral: [{ hex: "#EEEFE9" }] } },
    brandMark: { name: "PostHog", hasArtwork: false },
  },
];

mkdirSync(OUT, { recursive: true });

const results = [];
for (const site of SITES) {
  process.stdout.write(`\n══ ${site.key} — ${site.url} ══════════════════\n`);

  const type = resolveBusinessType({ industry: site.business.industry, description: site.business.description });
  console.log(`  business type: ${type}${type === "saas" || type === "app" ? "" : "  ⚠️ NOT SOFTWARE — the branch will not be taken"}`);

  const row = { key: site.key, url: site.url, businessType: type };

  /**
   * Stage one, the diagnostic half: what the classifier saw and what it called it. Run
   * separately from scrapeSoftwareProduct so the manifest can show the full category
   * breakdown rather than only the one picture that won.
   */
  let page;
  try {
    page = await scrapePage(site.url, { screenshot: false, images: true, html: false });
  } catch (err) {
    console.log(`  SCRAPE FAILED: ${err.message}`);
    results.push({ ...row, error: `scrape: ${err.message}` });
    continue;
  }
  const prefiltered = await filterImagesBySize(page.images || []);
  console.log(`  images: ${(page.images || []).length} found → ${prefiltered.length} survived the size filter`);

  const { images: classified } = await classifyImages(page.images || [], {
    business_name: site.business.name,
    industry: site.business.industry,
    description: site.business.description,
    maxImages: 10,
  }, prefiltered);

  const byCategory = {};
  for (const c of classified) byCategory[c.category] = (byCategory[c.category] || 0) + 1;
  console.log(`  classified: ${JSON.stringify(byCategory)}`);
  row.imagesFound = (page.images || []).length;
  row.imagesFiltered = prefiltered.length;
  row.byCategory = byCategory;
  row.classified = classified.map((c) => ({ category: c.category, relevance: c.relevance, description: c.description, url: c.url }));

  // ⚠️ THE NUMBER THIS WHOLE CHANGE IS ABOUT. It was zero for every business ever measured.
  const screenshots = classified.filter((c) => c.category === "screenshot");
  console.log(`  SCREENSHOTS RECOGNISED: ${screenshots.length}`);

  // Stage one, the real call — the same one the tutorial route makes. It may spend a
  // SECOND page when the homepage showed no interface, which is the case this harness
  // found on a real site and is the reason that fallback exists.
  const product = await scrapeSoftwareProduct(site.url, {
    businessName: site.business.name,
    industry: site.business.industry,
    description: site.business.description,
  });
  row.product = product;
  console.log(`  PRODUCT ROW: ${product ? `"${product.title}"` : "(none)"}`);
  console.log(`  ATTACHED PICTURE: ${product?.imageUrl || "(none)"}`);

  if (!product?.imageUrl) {
    console.log("  → nothing to attach, so the ad path is no better off. Stopping here for this site.");
    results.push(row);
    continue;
  }

  /**
   * ⚠️ THE PICTURE IS INLINED AS A DATA URI FIRST, AND PRODUCTION DOES NOT NEED THIS.
   * Both the art director's vision call and fal fetch a URL server-side and obey the
   * host's robots.txt, and a real SaaS CDN often disallows them — measured here, one site
   * lost its whole brief to "This URL is disallowed by the website's robots.txt file".
   * By the time the product path runs for real, saveImageToAssets has already downloaded
   * the file into our own storage and what travels is a signed URL. Downloading here is
   * how the harness reproduces that, not a workaround for a product bug.
   */
  let reference = product.imageUrl;
  try {
    const res = await fetch(product.imageUrl);
    const buf = Buffer.from(await res.arrayBuffer());
    const mime = res.headers.get("content-type") || "image/png";
    reference = `data:${mime};base64,${buf.toString("base64")}`;
    console.log(`  inlined the picture: ${(buf.length / 1024).toFixed(0)}KB ${mime}`);
  } catch (err) {
    console.log(`  could not inline the picture (${err.message}) — sending the URL`);
  }

  /**
   * Stage two: the ad the business can now make. The screenshot goes in as a PRODUCT
   * reference, not a screen picture — it is what this company sells, so it carries the
   * identity lock, and subjectVocabularyFor("saas") already knows that locking an interface
   * means its layout, its own text and its colours rather than "materials and label".
   */
  const directed = await artDirectAd({
    business: site.business,
    product: { title: product.title, description: product.description },
    angle: site.angle,
    headline: site.headline,
    cta: site.cta,
    brand: site.brand,
    brandMark: site.brandMark,
    productImageUrls: [reference],
    adIndex: 0,
  });

  if (!directed?.prompt) {
    console.log("  art director returned nothing");
    results.push({ ...row, error: "art_director_failed" });
    continue;
  }

  console.log(`\n  EVIDENCE: ${directed.evidence || "(none)"}`);
  console.log(`  FINISH: ${directed.finish || "(none)"}`);
  console.log(`\n  SCENE: ${directed.prompt}\n`);
  row.evidence = directed.evidence || null;
  row.finish = directed.finish || null;
  row.summary = directed.summary || null;
  row.prompt = directed.prompt;

  if (!noImages) {
    const img = await editImage({
      instruction: directed.prompt,
      aspectRatio: "1:1",
      needsText: true,
      // The screenshot as real pixels — this is the half that used to be impossible.
      imageUrls: [reference],
    });
    if (img?.ok && img.url) {
      const bytes = Buffer.from(await (await fetch(img.url)).arrayBuffer());
      const file = path.join(OUT, `${site.key}.jpg`);
      writeFileSync(file, bytes);
      row.image = file;
      console.log(`  IMAGE: ${file}`);
    } else {
      row.imageError = img?.error || "render failed";
      console.log(`  IMAGE FAILED: ${row.imageError}`);
    }
  }

  results.push(row);
}

writeFileSync(path.join(OUT, "manifest.json"), JSON.stringify(results, null, 2));
console.log(`\nWrote ${path.join(OUT, "manifest.json")}\n`);
