#!/usr/bin/env node
/**
 * test-ad-layouts.mjs
 *
 * Side-by-side proof for the AD_LAYOUTS rotation: renders the SAME cohort with
 * the layout layer OFF (what the campaign path sent before) and ON, so you can
 * look at both and decide whether it earns its keep.
 *
 * It calls buildAdInstruction / layoutForAdIndex / buildAngleBrief directly —
 * the same pure functions generateOneCreative uses — so the prompts are the real
 * ones, not a re-creation that can drift.
 *
 * Usage:
 *   npm run test-layouts -- --dry                 # print prompts only, no spend
 *   npm run test-layouts                          # generate 2 ads x 2 arms = 4 images
 *   npm run test-layouts -- --ads 4               # 4 ads x 2 arms = 8 images
 *   npm run test-layouts -- --product "Ellie Pad" # pick the seed product by title
 *   npm run test-layouts -- --on-only             # skip the OFF arm (half the spend)
 *
 * Output: /tmp/ad-layouts/<off|on>-<n>-<layout>.png, plus prompts.txt
 *
 * COST: each generated image is a real nano-banana-pro/edit call billed to your
 * Fal account. It does NOT go through runFalOp, so no Blot credits are metered.
 * --dry spends nothing. Default run is 4 images.
 */

import "dotenv/config";
import { config as loadEnv } from "dotenv";
import { createClient } from "@supabase/supabase-js";
import { fal } from "@fal-ai/client";
import fs from "node:fs";
import { buildAdInstruction } from "@/lib/ads/creative/buildAdInstruction";
import { layoutForAdIndex } from "@/lib/ads/creative/adLayouts";
import { buildAngleBrief, techniqueForAdIndex } from "@/lib/ads/creative/angleDirection";

loadEnv({ path: ".env.local" });

const args = process.argv.slice(2);
const flag = (name) => args.includes(`--${name}`);
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};

const DRY = flag("dry");
const ON_ONLY = flag("on-only");
const AD_COUNT = Math.max(1, Math.min(8, parseInt(opt("ads", "2"), 10) || 2));
const PRODUCT_TITLE = opt("product", "Ellie Pad");
const OUT_DIR = "/tmp/ad-layouts";

// Stand-in for what the cohort brief pass writes. Swap these to test your own
// copy — the point of the harness is the LAYOUT, not this wording.
const ANGLE_LABEL = opt("angle", "Pee pad that fits your home aesthetic");
const HEADLINE = opt("headline", "MATCHES YOUR HOME");
const CALLOUTS = (opt("callouts", "MACHINE WASHABLE,LEAK-PROOF") || "")
  .split(",").map((s) => s.trim()).filter(Boolean).slice(0, 2);

function die(msg) {
  console.error(`\n  ${msg}\n`);
  process.exit(1);
}

async function seedImage() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) die("Missing NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY in .env.local");
  const supabase = createClient(url, key);

  const { data, error } = await supabase
    .from("assets")
    .select("storage_path, file_name, products!inner(title, description)")
    .ilike("products.title", `%${PRODUCT_TITLE}%`)
    .not("file_name", "like", "generated_%")
    .not("file_name", "like", "replicated_%")
    .limit(1);
  if (error) die(`Supabase: ${error.message}`);
  if (!data?.length) die(`No product photo found for a product matching "${PRODUCT_TITLE}".`);

  const row = data[0];
  const signed = await supabase.storage.from("assets").createSignedUrl(row.storage_path, 3600);
  if (signed.error) die(`Could not sign the product image: ${signed.error.message}`);
  return {
    url: signed.data.signedUrl,
    product: { title: row.products.title, description: row.products.description },
  };
}

function promptFor(adIndex, withLayout, product) {
  const technique = techniqueForAdIndex(adIndex);
  const layout = layoutForAdIndex(adIndex);
  return {
    layoutId: withLayout ? layout.id : "none",
    techniqueId: technique.id,
    text: buildAdInstruction({
      prompt: buildAngleBrief({ angle: { label: ANGLE_LABEL }, technique }),
      products: [product],
      business: { industry: "Pets & Animals", audience: "Design-obsessed pet parents" },
      headline: HEADLINE,
      mode: "direct",
      layout: withLayout ? layout : null,
      callouts: withLayout ? CALLOUTS : [],
    }),
  };
}

async function generate(label, prompt, imageUrl) {
  try {
    const r = await fal.subscribe("fal-ai/nano-banana-pro/edit", {
      input: { prompt, image_urls: [imageUrl], num_images: 1, aspect_ratio: "1:1" },
    });
    const url = r?.data?.images?.[0]?.url;
    if (!url) return console.log(`  ✗ ${label} — model returned no image`);
    const buf = Buffer.from(await (await fetch(url)).arrayBuffer());
    fs.writeFileSync(`${OUT_DIR}/${label}.png`, buf);
    console.log(`  ✓ ${label}  (${(buf.length / 1024).toFixed(0)}KB)`);
  } catch (e) {
    console.log(`  ✗ ${label} — ${e?.status || ""} ${(e?.message || "").slice(0, 120)}`);
  }
}

(async () => {
  const arms = ON_ONLY ? [true] : [false, true];
  const { url: imageUrl, product } = await seedImage();

  fs.mkdirSync(OUT_DIR, { recursive: true });
  const lines = [];
  const jobs = [];

  for (const withLayout of arms) {
    const arm = withLayout ? "on" : "off";
    for (let i = 0; i < AD_COUNT; i++) {
      const { text, layoutId, techniqueId } = promptFor(i, withLayout, product);
      const label = `${arm}-${i}-${layoutId}`;
      lines.push(`### ${label}  (staging: ${techniqueId})\n${text}\n`);
      jobs.push({ label, text });
    }
  }

  fs.writeFileSync(`${OUT_DIR}/prompts.txt`, lines.join("\n"));
  console.log(`\nProduct: ${product.title}`);
  console.log(`Prompts: ${OUT_DIR}/prompts.txt`);

  if (DRY) {
    console.log(`\n${lines.join("\n")}`);
    console.log(`Dry run — nothing generated, nothing billed.\n`);
    return;
  }

  const credentials = process.env.FAL_KEY || process.env.FAL_API_KEY;
  if (!credentials) die("Missing FAL_KEY (or FAL_API_KEY) in .env.local");
  fal.config({ credentials });

  console.log(`\nGenerating ${jobs.length} image(s) — real Fal spend on your account:\n`);
  await Promise.all(jobs.map((j) => generate(j.label, j.text, imageUrl)));
  console.log(`\nDone. Open them:  open ${OUT_DIR}\n`);
})();
