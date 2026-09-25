#!/usr/bin/env vite-node
/**
 * retest-ad-quality — run the art director across four business types and render each one.
 *
 * Why this exists: verifying a change to the ad brief currently means opening the app, picking
 * a brand kit, answering the angle question, waiting ninety seconds, and reading the terminal
 * for one log line — per business type. Four business types is most of an hour, and the thing
 * being judged (did the evidence name a THING, did the nested picture get a subject) is decided
 * long before the picture appears.
 *
 * This calls the same `artDirectAd` the product calls, with hand-built context instead of a
 * database, then sends each finished prompt to the same fal helper `renderCreative` uses. No
 * auth, no session, no credits ledger — so it runs in one command and reads out what the four
 * changes of 2026-09-08 actually did:
 *
 *   1. evidence names a thing rather than a category
 *   2. `one card, close up` can hold the made thing rather than only chrome
 *   3. a nested picture gets a described subject rather than an empty container
 *   4. quotation marks are delimiters, not lettering
 *
 * ⚠️ IT SPENDS REAL MONEY on the owner's own fal key: one image per profile, four by default,
 * at roughly $0.15 each. Pass --no-images to get the evidence and the scenes for free, which is
 * where three of the four questions above are actually answered.
 *
 * Usage:
 *   npx vite-node -c scripts/vite.scripts.config.mjs scripts/retest-ad-quality.mjs
 *   npx vite-node -c scripts/vite.scripts.config.mjs scripts/retest-ad-quality.mjs -- --no-images
 *
 * Output: scripts/.retest-out/  (manifest.json + one .jpg per profile)
 */

import { mkdirSync, writeFileSync } from "fs";
import path from "path";
import { loadEnvConfig } from "@next/env";

// ⚠️ BEFORE ANY APP IMPORT THAT READS A KEY AT MODULE SCOPE. loadEnvConfig populates
// process.env from .env.local the way `next dev` does, so this script uses exactly the
// credentials the running app uses and never has to be handed one.
loadEnvConfig(process.cwd());

const { artDirectAd } = await import("@/lib/ai/agents/blot/creativePhase/generation/artDirectAd");
const { generateImage } = await import("@/services/fal");

const OUT = path.resolve("scripts/.retest-out");
const noImages = process.argv.includes("--no-images");
// --only=key,key — iterate on one profile without paying to re-render the rest.
const onlyArg = process.argv.find((a) => a.startsWith("--only="));
const only = onlyArg ? new Set(onlyArg.slice(7).split(",").filter(Boolean)) : null;

/**
 * Four profiles mirroring the owner's own dogfood runs, so the output is comparable to the
 * screenshots from 2026-09-08 rather than to a fresh set of unrelated ads.
 *
 * Each is the shape `artDirectAd` receives from generateAdImage on the chat path: a business,
 * a product, an angle, the words that go in the frame, and the brand's own palette.
 */
const PROFILES = [
  {
    key: "blot-split",
    note: "Run 1. The one that came back with an empty rectangle on the phone.",
    args: {
      business: { name: "Blot", industry: "B2B SaaS platform", audience: "owner-operators running their own Meta ads" },
      product: { title: "Blot", description: "An AI creative strategist and media buyer that plans, builds and runs Meta ads" },
      angle: { label: "Ads that run themselves", hook: "Meta ads that run themselves", awareness: "solution_aware" },
      headline: "Meta ads that run themselves",
      cta: "Try Free",
      userScene: "on the left side have the headline, on the right side show a phone with an AI generated ad creative for a product",
      brand: { colors: { primary: [{ hex: "#795DA5" }], neutral: [{ hex: "#FAFAFA" }] } },
      brandMark: { name: "Blot", hasArtwork: false },
    },
  },
  {
    key: "blot-cost-value",
    note: "Run 2. Evidence said 'the output card, NOT the dashboard' and a dashboard shipped.",
    args: {
      business: { name: "Blot", industry: "B2B SaaS platform", audience: "founders paying agency retainers" },
      product: { title: "Blot", description: "An AI creative strategist and media buyer that plans, builds and runs Meta ads", price_cents: 5900 },
      angle: { label: "Cost value against an agency", hook: "$3k/mo agency work for $59", awareness: "solution_aware" },
      headline: "$3k/mo agency work for $59",
      cta: "Try Blot Free",
      brand: { colors: { primary: [{ hex: "#795DA5" }], neutral: [{ hex: "#FAFAFA" }] } },
      brandMark: { name: "Blot", hasArtwork: false },
    },
  },
  {
    key: "alo-apparel",
    note: "Run 3. The best of the four. Watch whether the background is still blurred.",
    args: {
      business: { name: "ALO", industry: "Fashion & Apparel ecommerce", audience: "women who train and go straight out" },
      product: { title: "Sherpa Snow Angel Puffer", description: "A black sherpa puffer jacket worn over training kit", price_cents: 29800 },
      angle: { label: "One jacket, studio to street", hook: "From the mat to everywhere else", awareness: "problem_aware" },
      headline: "From the mat to everywhere else.",
      cta: "Shop Now",
      brand: { colors: { primary: [{ hex: "#01305C" }], neutral: [{ hex: "#FFFFFF" }] } },
      brandMark: { name: "ALO", hasArtwork: false },
    },
  },
  {
    key: "lolliday-service",
    note: "Run 4. Structurally the soundest one.",
    args: {
      business: { name: "Lolliday", industry: "Professional Services", description: "A full-service event design and styling studio in Atlanta offering custom balloon installations, invitations, cakes and florals", audience: "parents planning milestone parties" },
      product: { title: "Event florals", description: "Custom floral centrepieces and installations for parties" },
      angle: { label: "The detail guests remember", hook: "The detail that makes the whole party", awareness: "problem_aware" },
      headline: "The detail that makes the whole party.",
      cta: "Book Now",
      brand: { colors: { primary: [{ hex: "#1B3B5B" }], neutral: [{ hex: "#FFFFFF" }] } },
      brandMark: { name: "Lolliday", hasArtwork: false },
    },
  },
];

// The chat path never passes an ad index, so every one-off generates at 0. Mirrored here on
// purpose: this run should reproduce what a real chat ad does, including that limitation.
const AD_INDEX = 0;

mkdirSync(OUT, { recursive: true });

const results = [];
for (const profile of PROFILES) {
  if (only && !only.has(profile.key)) continue;
  process.stdout.write(`\n── ${profile.key} ─────────────────────────────\n${profile.note}\n`);

  const directed = await artDirectAd({
    ...profile.args,
    adIndex: AD_INDEX,
    hasProductPhoto: Boolean(profile.args.productImageUrls?.length),
  });
  if (!directed?.prompt) {
    console.log("  art director returned nothing (it fails open to the template in production)");
    results.push({ ...profile, error: "art_director_failed" });
    continue;
  }

  console.log(`\n  EVIDENCE: ${directed.evidence || "(none returned)"}`);
  console.log(`\n  SCENE: ${directed.prompt}\n`);

  const row = {
    key: profile.key,
    note: profile.note,
    evidence: directed.evidence || null,
    summary: directed.summary || null,
    prompt: directed.prompt,
    image: null,
  };

  if (!noImages) {
    // needsText true: every profile carries a headline, and the productless path leans on it.
    const img = await generateImage({ instruction: directed.prompt, aspectRatio: "1:1", needsText: true });
    if (img?.ok && img.url) {
      const bytes = Buffer.from(await (await fetch(img.url)).arrayBuffer());
      const file = path.join(OUT, `${profile.key}.jpg`);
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
