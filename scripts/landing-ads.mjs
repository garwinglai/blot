#!/usr/bin/env node
/**
 * landing-ads.mjs — regenerate the two example ads in the landing page's
 * Before/After section, through the real creative pipeline.
 *
 * WHY THIS EXISTS SEPARATELY FROM creative-lab.mjs
 * The lab loads a real advertiser out of the database to judge prompt changes
 * against a real brand kit. These ads are the opposite job: they are marketing
 * for a FICTIONAL advertiser, and there is no row in the database for them —
 * inventing one would put a fake business in the product's own data to render a
 * picture for a web page. So the advertiser is declared here as literals, and
 * everything downstream is the same code the campaign build runs:
 * artDirectAd → renderCreativeChecked → Fal.
 *
 * ⚠️ TWO ANGLES OF ONE PRODUCT, NOT TWO PRODUCTS. The chat bubble above these
 * ads asks for ads for "@MyProduct", singular. The previous pair was a coffee
 * bag and a greens powder — two different companies' products answering one
 * request, which is not what Blot does and not what the card claims. One
 * product, two angles, is the real output shape.
 *
 * ⚠️ 4:5, NOT 1:1. The landing card frames these at aspect-[4/5] because that is
 * Meta's feed ratio. Generating square and letting CSS crop takes 20% off the
 * BOTTOM of the image, which is exactly where an ad keeps its call to action.
 *
 * Usage:
 *   node scripts/landing-ads.mjs --dry     # write prompts, spend nothing
 *   node scripts/landing-ads.mjs           # generate both ads
 *
 * COST: one Fal image per angle, plus a reroll for any that fails the validity
 * gate. --dry is free and is how you read the prompt before paying to see it.
 */

import "dotenv/config";
import { config as loadEnv } from "dotenv";
import fs from "node:fs";
import path from "node:path";
import { artDirectAd } from "@/lib/ai/agents/blot/creativePhase/generation/artDirectAd";
import { registerForAdIndex } from "@/lib/ai/agents/blot/creativePhase/generation/buildArtDirectorPrompt";
import { resolveBusinessType } from "@/lib/ai/agents/blot/creativePhase/generation/businessTypeRegisters";
import { renderCreativeChecked } from "@/lib/ai/agents/blot/creativePhase/generation/renderCreativeChecked";

loadEnv({ path: ".env.local" });

const args = process.argv.slice(2);
const DRY = args.includes("--dry");
// Regenerate a single slot. A reroll costs a Fal image, and when only one of the
// two ads is wrong there is no reason to pay for the one that is right.
const ONLY = args.includes("--only") ? Number(args[args.indexOf("--only") + 1]) : null;
const OUT = "/private/tmp/claude-501/landing-ads";

/**
 * The advertiser. Fictional, and deliberately an ordinary small ecommerce
 * business rather than an aspirational brand — the reader is supposed to
 * recognise themselves in it, not admire it.
 */
const business = {
  name: "Northbound Coffee",
  // ⚠️ SAY "ECOMMERCE" AND "BEVERAGE" OUT LOUD. resolveBusinessType matches on
  // literal words and has no pattern for "coffee", so "Coffee roaster, direct to
  // consumer subscription" matched nothing and fell through to its last line —
  // `hasProductPhoto ? "ecommerce" : "saas"` — classifying a bag of beans as SaaS
  // and drawing the ads from the SaaS register menu. This wording is not gaming
  // the classifier, it is what the business literally is.
  industry: "Ecommerce, food and beverage. A coffee roaster selling direct to consumers.",
  description:
    "Single origin coffee roasted the day it ships. A subscription arrives every two weeks, and it can be skipped, paused or cancelled from the account page at any time. Sold in 12oz bags, whole bean or ground to order.",
  audience:
    "People who make coffee at home every morning and are tired of supermarket bags that were roasted months ago.",
};

/**
 * ⚠️ THE NESTED SHAPE. Production passes `ctx.brand.visual` out of
 * buildCreativePhaseContext, whose keys are the brand kit's NORMALIZED `colors`
 * and `typography` — objects with a `hex`, not the raw `brand_colors` column.
 * Getting this wrong does not error; it silently generates with no palette,
 * which then looks like a finding about the art director.
 */
const brand = {
  colors: [
    { hex: "#1F3B2C", role: "primary" },
    { hex: "#F2ECE1", role: "background" },
    { hex: "#C4703A", role: "accent" },
  ],
  typography: [],
  visual_style_tags: ["warm", "natural light", "home kitchen", "editorial"],
  photography_style:
    "Warm natural window light on a wooden kitchen counter, shallow depth of field, real morning mess rather than a styled studio set",
  visual_profile: null,
};

const product = {
  title: "Northbound coffee subscription, 12oz bag",
  description:
    "Single origin beans roasted the day the bag ships and delivered every two weeks. Skip or cancel any time.",
  price_cents: 2200,
};

/**
 * Two angles on the SAME product. The pair has to look like one campaign, so
 * they share the product and the palette and differ only in what they argue:
 * one sells the thing in the bag, the other sells the habit it replaces. That is
 * the split a competent media buyer would actually test first.
 */
const ANGLES = [
  /**
   * ⚠️ DO NOT PUT A RIVAL PRODUCT IN THE BUYER_REASON. The first version of this
   * angle said "the bag they buy at the supermarket", and the art director did
   * the obvious thing: it staged a second, competitor bag in the frame. Fal
   * rendered a legible Folgers Classic Roast, the validity gate caught it as
   * foreign_brand, the reroll produced it AGAIN, and the pipeline shipped the
   * defect. Naming a rival category object is enough to summon a real rival.
   *
   * The problem is the same problem, told through the advertiser's OWN product:
   * a roast date. That gives the "problem moment" register something concrete
   * and brandless to shoot, and it cannot resolve into someone else's packaging.
   */
  {
    label: "Freshness",
    hook: "Check the roast date.",
    buyer_reason:
      "Beans sit for months between roasting and the first cup, and by then the flavour is flat.",
    angle_strategy: "quality",
    awareness: "problem_aware",
    headline: "Roasted the day it ships.",
    cta: "Start my subscription",
  },
  {
    label: "Cost of the habit",
    hook: "Cheaper than two coffee shop runs.",
    buyer_reason:
      "They spend more on takeaway coffee in a week than a whole bag costs.",
    angle_strategy: "cost_value",
    awareness: "solution_aware",
    headline: "Two coffee runs. Or a whole bag.",
    cta: "Start my subscription",
  },
];

const businessType = resolveBusinessType({
  industry: business.industry,
  description: business.description,
  hasProductPhoto: false,
});

/**
 * ⚠️ GATED THE SAME WAY PRODUCTION GATES. There are no people-tagged assets and
 * no reviews for a business that does not exist, so both flags are false — which
 * is exactly what resolvePeopleSource / resolveReviewProof would return for an
 * advertiser with an empty asset library. Leaving them true would let the
 * rotation assign "the person" register and invent a founder for a fake company.
 */
const personOpts = { allowPersonIdentity: false, allowTestimonial: false };
const reg = (i) => registerForAdIndex(i, businessType, personOpts);

fs.mkdirSync(OUT, { recursive: true });

console.log(`\n${business.name} · type=${businessType}`);
console.log(`palette: ${brand.colors.map((c) => c.hex).join(" ")}`);
console.log(`mode: text-to-image · 4:5 · ${DRY ? "DRY (no spend)" : "GENERATING"}\n`);

for (let i = 0; i < ANGLES.length; i++) {
  if (ONLY !== null && i !== ONLY) continue;
  const angle = ANGLES[i];
  const peers = ANGLES.map((_, j) => j).filter((j) => j !== i).map((j) => reg(j));

  const drafted = await artDirectAd({
    product,
    business,
    angle,
    brand,
    headline: angle.headline,
    cta: angle.cta,
    callouts: [],
    assignedRegister: reg(i),
    peerRegisters: [...new Set(peers)],
    brandMark: { name: business.name, hasArtwork: false },
    productImageUrls: [],
    frameShape: "square",
    ...personOpts,
    reviewProof: null,
  });

  const prompt =
    typeof drafted === "string" ? drafted : drafted?.prompt || drafted?.scene || "";
  if (!prompt) {
    console.log(`  ~ ad${i}: art director returned nothing, skipping`);
    continue;
  }

  const words = prompt.split(/\s+/).length;
  const negs = (prompt.match(/\b(no|not|never|avoid|without|nothing|neither|nor|exclude)\b/gi) || []).length;
  console.log(`  ad${i} [${reg(i)}] ${angle.label} · ${words}w · ${negs} negations`);
  fs.writeFileSync(path.join(OUT, `prompt${i}.txt`), prompt);

  if (DRY) continue;

  const res = await renderCreativeChecked({
    advertiser: business.name,
    headline: angle.headline,
    renderArgs: {
      intent: "scene",
      approvedPrompt: prompt,
      imageUrls: [],
      aspectRatio: "4:5",
      needsText: true,
    },
  });
  if (!res?.ok) {
    console.log(`     ✗ ${res?.error || "generation failed"}`);
    continue;
  }
  const gate = res.inspection
    ? `${res.retried ? "REROLLED · " : ""}${res.inspection.defects.length ? `SHIPPED WITH ${res.inspection.defects.join(",")}` : "clean"}`
    : "gate did not run";
  const buf = Buffer.from(await (await fetch(res.url)).arrayBuffer());
  fs.writeFileSync(path.join(OUT, `ad${i}.png`), buf);
  console.log(`     ✓ ad${i}.png  ${gate}`);
}

console.log(`\n→ ${OUT}\n`);
