#!/usr/bin/env node
/**
 * creative-lab.mjs — the tight loop for judging ad-image quality.
 *
 * A full campaign build is the wrong instrument for tuning creative: it costs a
 * plan, a cohort brief, a copy pass and three images to see ONE change to the
 * art director, it takes minutes, and half of what it exercises is not the thing
 * under test. This runs the real generation path for N angles and nothing else.
 *
 * It calls artDirectAd + generateImage/editImage — THE SAME functions the
 * campaign build calls — so a prompt seen here is the prompt production sends.
 * Anything re-created rather than imported would drift and quietly stop being
 * evidence.
 *
 * Pulls the real brand kit from the database by account email, so what it
 * generates is what THAT advertiser would actually get.
 *
 * Usage:
 *   node scripts/creative-lab.mjs --email garwing@blot.dev --dry
 *   node scripts/creative-lab.mjs --email garwing@blot.dev --angles 3
 *   node scripts/creative-lab.mjs --email garwing@blot.dev --label baseline
 *   node scripts/creative-lab.mjs --email garwing@blot.dev --ref <assetId> --fidelity exact
 *
 * Output: <outdir>/<label>/ad<N>.png + prompt<N>.txt + index.md
 *
 * COST: one Fal image per angle. --dry writes the prompts and spends nothing,
 * which is the mode to use when you are changing prompt text and want to READ
 * what changed before paying to look at it.
 */

import "dotenv/config";
import { config as loadEnv } from "dotenv";
import { createClient } from "@supabase/supabase-js";
import fs from "node:fs";
import path from "node:path";
import { artDirectAd } from "@/lib/ai/agents/blot/creativePhase/generation/artDirectAd";
import { buildReplicationInstruction } from "@/lib/ads/creative/buildReplicationInstruction";
import { hexes } from "@/lib/ai/agents/blot/creativePhase/generation/buildArtDirectorPrompt";
import { spreadRegisters, ctaForScene } from "@/lib/ai/agents/blot/simple/proposeAdScenes";
import { resolveBusinessType } from "@/lib/ai/agents/blot/creativePhase/generation/businessTypeRegisters";
import { resolvePeopleSource, canDepictPerson } from "@/lib/ads/creative/resolvePeopleSource";
import { resolveReviewProof, canQuoteCustomer } from "@/lib/ads/creative/resolveReviewProof";
import { pickTopReviews } from "@/lib/ai/agents/blot/creativePhase/curation/pickTopReviews";
import { generateImage } from "@/services/fal/generateImage";
import { renderCreativeChecked } from "@/lib/ai/agents/blot/creativePhase/generation/renderCreativeChecked";
import { editImage } from "@/services/fal/editImage";
import { buildBrandKit } from "@/lib/brand/buildBrandKit";

loadEnv({ path: ".env.local" });

const args = process.argv.slice(2);
const flag = (n) => args.includes(`--${n}`);
const opt = (n, d) => { const i = args.indexOf(`--${n}`); return i >= 0 && args[i + 1] ? args[i + 1] : d; };
const die = (m) => { console.error(`✗ ${m}`); process.exit(1); };

const EMAIL = opt("email", "garwing@blot.dev");
const DRY = flag("dry");
const LABEL = opt("label", DRY ? "dry" : "run");
const N = Number(opt("angles", "3"));
const REF_ASSET = opt("ref", null);
const FIDELITY = opt("fidelity", "exact");
const OUT = opt("out", "/tmp/creative-lab");
/**
 * ⚠️ WHICH i2i PATH. These are two different pipelines and conflating them produced
 * a false finding on 2026-08-15 ("image-to-image is broken"):
 *   reference — a shared AD whose layout is being copied. Goes to `referenceAdUrls`
 *               in production, buildReplicationInstruction, no art direction on exact.
 *   seed      — a photo of the PRODUCT to build a new ad around. Goes to
 *               `productImageUrls`, hits the identity lock, art-directed normally.
 * Passing an ad down the seed path tells the model the other company's ad IS the
 * product to preserve, and it obeys. Default is `reference`, because that is what a
 * user sharing an ad actually means.
 */
const MODE = opt("mode", "reference");

/**
 * The angles are FIXED, and that is the point. Judging a prompt change means
 * holding everything else still: same business, same angles, same slots, so a
 * difference between two runs is the change and not a different brief.
 *
 * These are the three the owner actually asked for on 2026-08-15, which is why
 * they are the benchmark — the ads they produced are the ones he called low
 * quality, so they are the bar to beat.
 */
const ANGLE_SETS = {
  Blot: [
    { label: "Automation", hook: "Meta campaigns in 60 seconds.", buyer_reason: "They run Meta ads by hand or pay an agency.", angle_strategy: "effort_saving", awareness: "solution_aware", headline: "Meta campaigns in 60 seconds.", cta: "Start free" },
    { label: "Campaign Diagnosis", hook: "Losing money on Meta ads? Blot tells you why.", buyer_reason: "They watch spend disappear with no explanation.", angle_strategy: "pain", awareness: "problem_aware", headline: "Where is your ad budget leaking?", cta: "Find the leak" },
    { label: "Money-Back Guarantee", hook: "Make your subscription back in 3 months or we refund it.", buyer_reason: "They have seen it and not committed.", angle_strategy: "risk_reversal", awareness: "product_aware", headline: "3 months to ROI or your money back", cta: "Start risk-free" },
  ],
  NomoHaus: [
    { label: "Washable, not disposable", hook: "Stop buying pee pads every week.", buyer_reason: "They are repurchasing disposables forever and hate the waste.", angle_strategy: "cost_value", awareness: "problem_aware", headline: "Wash it. Reuse it.", cta: "Shop now" },
    { label: "Furniture, not pet gear", hook: "The first pet bed you will not hide when guests arrive.", buyer_reason: "They care how their home looks and pet gear ruins it.", angle_strategy: "identity", awareness: "solution_aware", headline: "Looks like furniture", cta: "Shop now" },
    { label: "Older dogs, sore joints", hook: "For the dog who takes a moment to get up.", buyer_reason: "Their dog is ageing and the floor is too hard.", angle_strategy: "pain", awareness: "problem_aware", headline: "Easier on old joints", cta: "Shop now" },
  ],
  Lolliday: [
    { label: "The install makes the room", hook: "They walk in and stop talking.", buyer_reason: "They want one moment their guests photograph.", angle_strategy: "payoff", awareness: "solution_aware", headline: "The room they remember", cta: "Book a date" },
    { label: "One studio, whole event", hook: "Balloons, cake and invitations from one studio.", buyer_reason: "They are juggling four vendors and losing evenings to it.", angle_strategy: "effort_saving", awareness: "problem_aware", headline: "One studio. Whole event.", cta: "Book a date" },
    { label: "We set up and take down", hook: "You show up. We have already built it.", buyer_reason: "They dread the setup and the 11pm teardown.", angle_strategy: "effort_saving", awareness: "product_aware", headline: "We set up. We take down.", cta: "Book a date" },
  ],
};

const FALLBACK_ANGLES = [
  {
    label: "Automation: Meta Ads That Run Themselves",
    hook: "Meta campaigns in 60 seconds.",
    buyer_reason: "They are running Meta ads by hand or paying an agency, and want the same output in seconds.",
    angle_strategy: "effort_saving",
    awareness: "solution_aware",
    headline: "Meta campaigns in 60 seconds.",
    cta: "Start free",
  },
  {
    label: "Campaign Diagnosis: Find Where Your Budget's Leaking",
    hook: "Losing money on Meta ads? Blot tells you why.",
    buyer_reason: "They watch ad spend disappear with no explanation of where it went.",
    angle_strategy: "pain",
    awareness: "problem_aware",
    headline: "Where is your ad budget leaking?",
    cta: "Find the leak",
  },
  {
    label: "3-Month Money-Back Guarantee",
    hook: "Make your subscription fee back in 3 months or we refund it.",
    buyer_reason: "They have seen Blot and not committed; the guarantee removes the money risk.",
    angle_strategy: "risk_reversal",
    awareness: "product_aware",
    headline: "3 months to ROI or your money back",
    cta: "Start risk-free",
  },
];

// ── Load the real advertiser ────────────────────────────────────────────────

const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SECRET_KEY);
const { data: users } = await supabase.auth.admin.listUsers({ perPage: 200 });
const user = (users?.users || []).find((u) => u.email === EMAIL);
if (!user) die(`No auth user for ${EMAIL}`);

const kit = await buildBrandKit(supabase, user.id);
if (!kit) die(`No brand kit for ${EMAIL}`);

const { data: products } = await supabase
  .from("products").select("id, title, description, price_cents")
  .eq("user_id", user.id).order("created_at", { ascending: false }).limit(1);
const product = products?.[0] || null;

let refUrl = null;
if (REF_ASSET) {
  const { data: a } = await supabase.from("assets").select("storage_path").eq("id", REF_ASSET).maybeSingle();
  if (!a?.storage_path) die(`No asset ${REF_ASSET}`);
  const { data: signed } = await supabase.storage.from("assets").createSignedUrl(a.storage_path, 3600);
  refUrl = signed?.signedUrl || die("Could not sign the reference asset");
}

const business = {
  name: kit.business_name,
  industry: kit.industry,
  description: kit.business_description,
  audience: kit.target_audience,
};
/**
 * ⚠️ THE NESTED SHAPE, not the flat one. generateOneCreative passes
 * `ctx.brand.visual` from buildCreativePhaseContext — whose keys are the brand
 * kit's NORMALIZED `colors` / `typography`, not the raw `brand_colors` /
 * `typography_styles` columns. Reading the raw names off the flat kit yields
 * undefined and the harness generates with NO palette, which looks like a
 * finding about the art director and is really a bug in the instrument. Mirrors
 * buildCreativePhaseContext's `visual` block exactly.
 */
const brand = {
  colors: kit.colors || [],
  typography: kit.typography || [],
  visual_style_tags: kit.visual_style_tags || [],
  photography_style: kit.photography_style || null,
  visual_profile: kit.visual_profile || null,
};
const businessType = resolveBusinessType({
  industry: business.industry, description: business.description, hasProductPhoto: Boolean(refUrl),
});

/**
 * ⚠️ THE HARNESS MUST GATE PEOPLE THE SAME WAY PRODUCTION DOES, or it silently
 * tests a rotation nobody ships. Until 2026-08-15 this file called
 * registerForAdIndex with no third argument, so every lab run
 * drew from the UNFILTERED menu — including "the person", the register that
 * invented a founder for Lolliday. The gate was live in generateOneCreative and
 * the lab still reported the pre-gate behaviour, which is the worst kind of
 * harness bug: it makes a shipped fix look like it did not land.
 *
 * Mirrors generateOneCreative.js:561 exactly — same two inputs, same call.
 */
const { data: labAssets } = await supabase
  .from("assets").select("id, asset_category, is_logo").eq("user_id", user.id);
const peopleSource = resolvePeopleSource({
  assets: labAssets || [],
  adGuidance: kit?.ad_guidance || null,
});
/**
 * ⚠️ THE TESTIMONIAL GATE, MIRRORED. Same reason the register rotation and the
 * replicate branch are mirrored: a bench that skips a guard production runs
 * cannot tell you whether the guard works, and flatters the path it skips.
 * Reviews reach production through voice_anchors; here they come straight from
 * the table and through the SAME curation production uses.
 */
const { data: labReviews } = await supabase
  .from("product_reviews").select("rating, body, reviewer_name, reviewer_verified, reviewed_at")
  .eq("user_id", user.id).order("reviewed_at", { ascending: false, nullsFirst: false }).limit(50);
const reviewProof = resolveReviewProof({ reviews: pickTopReviews(labReviews || [], { maxN: 10 }) });
const personOpts = {
  allowPersonIdentity: canDepictPerson(peopleSource),
  allowTestimonial: canQuoteCustomer(reviewProof),
};
/**
 * ⚠️ SPREAD, NOT ROTATED, because production stopped rotating on 2026-08-19. Calling
 * registerForAdIndex here would bench a shot allocation nobody ships — the same class
 * of harness bug as the ungated people menu above, and it would flatter the exact
 * change under test by making the set look spread when the shipped code is what
 * spreads it. spreadRegisters is imported from the tool itself, never re-created.
 */
const REGISTERS = spreadRegisters(
  [...Array(Math.min(N, 12)).keys()].map((i) => ({ ad_index: i })),
  businessType,
  personOpts,
);
// ⚠️ .name — spreadRegisters returns { name, source } since 2026-08-19 so the shot's
// provenance can be recorded. Passing the object straight to assignedRegister benches
// a brief production never sends.
const reg = (i) => REGISTERS.get(i)?.name;
console.log(
  `reviews: ${(labReviews || []).length} on file · quotable=${personOpts.allowTestimonial}`
  + `${reviewProof ? ` · "${reviewProof.quote.slice(0, 60)}"` : ""}`
);
console.log(
  `people: ${peopleSource.mode} (${peopleSource.reason}) · ` +
  `depict=${personOpts.allowPersonIdentity} · people-tagged assets=` +
  `${(labAssets || []).filter((a) => a.asset_category === "people" && !a.is_logo).length}`
);

const ANGLES = ANGLE_SETS[business.name] || FALLBACK_ANGLES;
console.log(`angles: ${ANGLE_SETS[business.name] ? business.name : "FALLBACK (Blot)"}`);

const dir = path.join(OUT, LABEL);
fs.mkdirSync(dir, { recursive: true });

console.log(`\n${business.name} · ${business.industry} · type=${businessType}`);
console.log(`brand colours: ${JSON.stringify(brand.colors)}`);
console.log(`visual_style_tags: ${JSON.stringify(kit.visual_style_tags)}  photography_style: ${kit.photography_style}`);
console.log(`product: ${product?.title} ${product?.price_cents ? `$${product.price_cents / 100}` : "(no price)"}`);
console.log(`mode: ${refUrl ? `${MODE} (${FIDELITY})` : "text-to-image"}  angles: ${N}  label: ${LABEL}\n`);

// ── Generate ────────────────────────────────────────────────────────────────

const rows = [];
for (let i = 0; i < Math.min(N, ANGLES.length); i++) {
  const angle = ANGLES[i];
  const peers = [...Array(Math.min(N, ANGLES.length)).keys()]
    .filter((j) => j !== i).map((j) => reg(j));

  /**
   * ⚠️ THE REFERENCE PATH IS A DIFFERENT PIPELINE, not artDirectAd with an extra
   * image, and wiring it as the latter cost a whole false finding on 2026-08-15
   * ("image-to-image is broken"). In generateOneCreative a shared ad arrives as
   * `referenceAdUrls`, takes its own branch (~line 246), and on EXACT fidelity
   * deliberately SKIPS art direction entirely — describing a picture in words and
   * re-rendering it cannot return the original, which is the whole point of asking
   * for the same layout back. `productImageUrls` stays empty on that branch.
   *
   * So this mirrors that branch rather than the seed one: buildReplicationInstruction
   * with the reference as the only image, and no scene written for it.
   */
  if (refUrl && MODE === "reference") {
    const instruction = buildReplicationInstruction({
      elements: [],
      headline: angle.headline,
      priceLabel: product?.price_cents ? `$${product.price_cents / 100}` : null,
      productFacts: business.description,
      fidelity: FIDELITY,
      brandName: business.name,
      brandColors: hexes(brand.colors),
      businessType,
    });
    const words = instruction.split(/\s+/).length;
    const negs = (instruction.match(/\b(no|not|never|avoid|without|nothing|neither|nor)\b/gi) || []).length;
    console.log(`  ad${i} [replicate:${FIDELITY}] ${words}w · ${negs} negations`);
    fs.writeFileSync(path.join(dir, `prompt${i}.txt`), instruction);
    rows.push({ i, angle: angle.label, register: `replicate:${FIDELITY}`, words, negs, hexes: 0 });
    if (!DRY) {
      /**
       * ⚠️ THROUGH THE GATE, exactly as generateOneCreative.js:426 does. This branch
       * called Fal's editImage directly until 2026-08-15, so every replication the
       * lab produced was UNCHECKED while production checked its own — the same
       * class of drift as the register rotation running ungated here for hours.
       * A bench that skips a guard production runs cannot tell you whether the
       * guard works, and quietly flatters the path it skips it on.
       */
      const r = await renderCreativeChecked({
        advertiser: business.name,
        headline: angle.headline,
        renderArgs: {
          intent: "replicate",
          approvedPrompt: instruction,
          imageUrls: [refUrl],
          aspectRatio: "1:1",
          needsText: true,
        },
      });
      if (!r?.ok) { console.log(`     ✗ ${r?.error}`); continue; }
      const g = r.inspection
        ? `${r.retried ? "REROLLED · " : ""}${r.inspection.defects.length ? `SHIPPED WITH ${r.inspection.defects.join(",")}` : "clean"}`
        : "gate did not run";
      fs.writeFileSync(path.join(dir, `ad${i}.png`), Buffer.from(await (await fetch(r.url)).arrayBuffer()));
      console.log(`     ✓ ad${i}.png  ${g}`);
      fs.appendFileSync(path.join(OUT, "gate-log.jsonl"), JSON.stringify({
        label: LABEL, business: business.name, businessType, adIndex: i,
        register: `replicate:${FIDELITY}`, retried: Boolean(r.retried),
        defects: r.inspection?.defects || [], checked: Boolean(r.inspection?.checked),
      }) + "\n");
    }
    continue;
  }

  const drafted = await artDirectAd({
    product, business, angle, brand,
    headline: angle.headline,
    // ⚠️ THROUGH ctaForScene, exactly as proposeAdScenes does. The claim-alone register
    // composes around its button; passing angle.cta raw would leave it null on a fixture
    // that omits one and reproduce the empty bottom third the harness exists to catch.
    cta: ctaForScene({ cta: angle.cta }, reg(i)),
    callouts: [],
    assignedRegister: reg(i),
    peerRegisters: [...new Set(peers)],
    brandMark: { name: business.name, hasArtwork: false },
    productImageUrls: refUrl ? [refUrl] : [],
    frameShape: "square",
    ...personOpts,
    reviewProof,
  });

  const prompt = typeof drafted === "string" ? drafted : (drafted?.prompt || drafted?.scene || "");
  if (!prompt) {
    // ⚠️ THIS IS NOT WHAT PRODUCTION DOES, and reporting it as a result cost a
    // false finding on 2026-08-15 ("the pipeline can return no ad at all").
    // generateOneCreative does `directed?.prompt || buildAdInstruction({...})`,
    // so a schema-invalid art direction falls back to a TEMPLATE prompt and the
    // ad still renders. Wiring that fallback in here is the right fix; until it
    // is, the skip is labelled so nobody reads it as a pipeline failure again.
    console.log(`  ~ ad${i}: art director returned nothing — LAB SKIPS, production would fall back to buildAdInstruction`);
    continue;
  }

  const words = prompt.split(/\s+/).length;
  const negs = (prompt.match(/\b(no|not|never|avoid|without|nothing|neither|nor|exclude)\b/gi) || []).length;
  const hexCount = (prompt.match(/#[0-9A-Fa-f]{6}/g) || []).length;
  console.log(`  ad${i} [${reg(i)}] ${words}w · ${negs} negations · ${hexCount} hex`);

  fs.writeFileSync(path.join(dir, `prompt${i}.txt`), prompt);
  rows.push({ i, angle: angle.label, register: reg(i), words, negs, hexes: hexCount });

  if (DRY) continue;

  // ⚠️ Through renderCreativeChecked, not straight to Fal: the validity gate is part
  // of the pipeline now, so a lab that bypasses it stops measuring production.
  const res = await renderCreativeChecked({
    advertiser: business.name,
    headline: angle.headline,
    renderArgs: {
      intent: refUrl ? "replicate" : "scene",
      approvedPrompt: prompt,
      imageUrls: refUrl ? [refUrl] : [],
      aspectRatio: "1:1",
      needsText: true,
    },
  });
  if (!res?.ok) { console.log(`     ✗ ${res?.error || "generation failed"}`); continue; }
  const gate = res.inspection
    ? `${res.retried ? "REROLLED · " : ""}${res.inspection.defects.length ? `SHIPPED WITH ${res.inspection.defects.join(",")}` : "clean"}`
    : "gate did not run";
  const buf = Buffer.from(await (await fetch(res.url)).arrayBuffer());
  fs.writeFileSync(path.join(dir, `ad${i}.png`), buf);
  console.log(`     ✓ ad${i}.png  ${gate}`);

  /**
   * ⚠️ THE REROLL RATE IS A BILLING NUMBER AND IT WAS ONLY EVER ESTIMATED.
   * Every reroll is a second Fal image for one ad slot, so the gate's cost is
   * (1 + reroll rate) x the old cost. It was guessed at 1.2-1.4x from a handful
   * of runs, and then one prompt rerolled 2 of 3. A guess is not good enough for
   * something that multiplies the largest per-campaign cost, so every generation
   * appends one line here and the rate is counted rather than remembered.
   */
  fs.appendFileSync(path.join(OUT, "gate-log.jsonl"), JSON.stringify({
    label: LABEL, business: business.name, businessType, adIndex: i,
    register: reg(i), retried: Boolean(res.retried),
    defects: res.inspection?.defects || [], checked: Boolean(res.inspection?.checked),
  }) + "\n");
}

const avg = (k) => (rows.reduce((s, r) => s + r[k], 0) / (rows.length || 1)).toFixed(1);
fs.writeFileSync(path.join(dir, "index.md"), [
  `# ${LABEL} — ${business.name}`,
  `mode: ${refUrl ? `i2i ${FIDELITY}` : "t2i"} · type: ${businessType}`,
  "",
  "| ad | register | words | negations | hex |",
  "|---|---|---|---|---|",
  ...rows.map((r) => `| ${r.i} ${r.angle} | ${r.register} | ${r.words} | ${r.negs} | ${r.hexes} |`),
  "",
  `**avg ${avg("words")} words · ${avg("negs")} negations · ${avg("hexes")} hex codes**`,
].join("\n"));

console.log(`\naverages: ${avg("words")} words · ${avg("negs")} negations · ${avg("hexes")} hex`);
console.log(`→ ${dir}\n`);
