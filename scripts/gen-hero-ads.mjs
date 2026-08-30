// One-off: the six ads in the hero marquee above the fold.
//
// ⚠️ SAME SIX BUSINESSES AS THE SET IT REPLACES. The alt text in
// content/landing-v2.js names each one (running shoe, prebiotic soda, fitness
// program, face serum, washable pet pad, linen blazer) and that copy is not
// being rewritten, so the pictures have to keep matching it. Change a business
// here and the alt text lies to a screen reader.
//
// ⚠️ THIS RUNS THE FULL PRODUCTION PATH, INCLUDING THE GATE — which the landing
// gallery did NOT. Each ad goes artDirectAd() -> renderCreativeChecked(), so the
// image is inspected for garbled text, duplicated text, invented figures and
// foreign brands, and rerolled once with a correction if it fails. Measured on
// 2026-08-30 across 8 ads: the gate fired on 25% of them, both real defects. The
// gallery skipped it and almost certainly ships two or three frames it would
// have caught. Do not write a new asset script that skips it.
//
// The foreign_brand check matters more here than anywhere else on the page: a
// soda can and a serum bottle both need a label, and a model asked for a can
// will happily letter it with a real drinks brand. The gate is what catches that
// before it ships.
//
// ⚠️ 832x1040, MATCHING THE SET IT REPLACES. The cells render about 128px wide
// (aspect-[4/5] at the strip's clamped height), so this is well past 2x on any
// display and there is no reason to store the raw 4MP frame.
//
// Run: npx vite-node --config vitest.config.js scripts/gen-hero-ads.mjs [--force] [--only=id,id]
import "dotenv/config";
import dotenv from "dotenv";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { artDirectAd } from "@/lib/ai/agents/blot/creativePhase/generation/artDirectAd";
import { renderCreativeChecked } from "@/lib/ai/agents/blot/creativePhase/generation/renderCreativeChecked";
import { generateObjectWithFallback } from "@/lib/ai";
import { z } from "zod";

dotenv.config({ path: ".env.local", override: true });

const ROOT = process.cwd();
const OUT = "public/landing/hero";
const W = 832;
const H = 1040;

// ⚠️ SIX DIFFERENT REGISTERS, ONE PER BUSINESS, AND THAT IS NOT THE CAMPAIGN
// ROTATION. In a real build one business gets its registers in index order, so
// six businesses at ad-index 0 would all come back as the SAME shot — six
// "problem moment" frames in a row, which is the one thing a variety strip
// cannot be. Each tile here is a different point in a different business's
// rotation, which is what a strip of six unrelated advertisers would actually
// look like.
//
// ⚠️ THE GYM DOES NOT GET "before / after", AND THAT IS A POLICY LINE, NOT A
// TASTE ONE. Meta prohibits before-and-after body imagery and ads implying
// negative self-perception, and a weight-loss transformation is the canonical
// rejected creative. Our own landing page is the last place that should model a
// creative Meta would reject, so the gym advertises the ROOM. Keep it that way.
const ADS = [
  {
    id: "shoes",
    register: "payoff in use",
    product: { name: "Trail running shoe", description: "A lightweight sage-green trail running shoe with an aggressive tread" },
    business: {
      industry: "footwear ecommerce",
      description: "Sells trail and road running shoes direct to consumers",
      audience: "Runners 25 to 40 training for a first ultra",
    },
    angle: {
      label: "Grip when the trail turns",
      hook: "The shoe that holds on wet rock",
      buyer_reason: "They have slipped on a descent and did not enjoy it",
      awareness: "solution_aware",
    },
    headline: "GRIP WHEN IT TURNS.",
    callouts: ["TRAIL GRIP", "8.1 OZ"],
    cta: "SHOP THE TRAIL",
    brand: { colors: ["#1F4034", "#E8DFC9", "#C2703C"] },
  },
  {
    id: "soda",
    register: "benefit stack",
    product: { name: "Prebiotic soda", description: "A slim can of prebiotic soda in a bright citrus flavour, the label carrying the words PREBIOTIC SODA over a citrus illustration and nothing else" },
    business: {
      industry: "beverage ecommerce",
      description: "Sells prebiotic sodas by the case on a subscription",
      audience: "Adults 25 to 45 cutting sugar who still want something cold and fizzy",
    },
    angle: {
      label: "The swap you actually keep",
      hook: "Two grams of sugar and it still tastes like soda",
      buyer_reason: "They have quit soda three times and gone back three times",
      awareness: "problem_aware",
    },
    headline: "2G OF SUGAR.",
    callouts: ["PREBIOTIC FIBRE", "NO ARTIFICIAL SWEETENER"],
    cta: "SHOP A CASE",
    brand: { colors: ["#E4552B", "#F6E7C5", "#1B3A2F"] },
  },
  {
    id: "gym",
    // ⚠️ A BEFORE/AFTER OF THE TRAINING, NOT OF A BODY. Owner asked for the
    // before/after structure back on 2026-08-30 after a type-only version. The
    // structure is fine; the SUBJECT is what Meta rejects. Its fitness policy
    // prohibits before-and-after body imagery and creatives implying negative
    // self-perception, and the asset this replaces did exactly that — "16 WEEKS.
    // NO CRASH DIETS. / WEEK 1 / WEEK 16" across a body comparison. Our own
    // landing page cannot showcase an ad the platform we sell into would refuse.
    //
    // Same bar, twelve weeks apart, is the same argument in a compliant subject:
    // it reads as progress instantly, it is honest about what a gym sells, and
    // there is no person in it to compare.
    //
    // ⚠️ THIS IS THE HARDEST FRAME ON THE PAGE FOR THE WORDMARK GATE. Six earlier
    // photographic attempts at this gym all came back branded ("Under Armour",
    // "ROGUE FITNESS", a squat rack lettered "ROGUE"), because real gym kit is
    // covered in logos — and a before/after is TWO photographic halves, so twice
    // the surface for one to land on. renderCreativeChecked's own notes say the
    // before/after register is 22% of generations and 71% of rerolls for exactly
    // this reason. Chalk, a bar and plates in tight frame is the lowest-logo
    // subject a gym has. If this starts failing the gate again, go to a
    // handwritten training log rather than widening the shot.
    register: "before / after",
    business: {
      industry: "gym",
      description: "A neighbourhood strength gym running coached small-group sessions",
      audience: "Adults 30 to 50 who have not trained in years and do not want a crowded chain gym",
    },
    angle: {
      label: "The same bar, twelve weeks apart",
      hook: "Week one you lift the bar. Week twelve you load it.",
      buyer_reason: "They want proof the coaching actually moves a number, not a promise about how they will look",
      awareness: "solution_aware",
    },
    headline: "WEEK 1. WEEK 12.",
    callouts: ["COACHED", "FIRST WEEK FREE"],
    cta: "BOOK A SESSION",
    brand: { colors: ["#22303C", "#E9E2D4", "#D2A03F"] },
  },
  {
    id: "skincare",
    register: "demo / proof",
    product: { name: "Face serum", description: "A face serum in a frosted glass dropper bottle" },
    business: {
      industry: "skincare ecommerce",
      description: "Sells a short range of face serums direct to consumers",
      audience: "Adults 28 to 45 with dull skin and no patience for long routines",
    },
    angle: {
      label: "Absorbs before you finish",
      hook: "It sinks in, so nothing sits on your face",
      buyer_reason: "Every serum they own leaves a film they can feel all morning",
      awareness: "product_aware",
    },
    headline: "SINKS IN. NO FILM.",
    callouts: ["FRAGRANCE FREE", "30ML"],
    cta: "SHOP THE SERUM",
    brand: { colors: ["#3C4A57", "#F1EAE0", "#C98A5B"] },
  },
  {
    id: "pet",
    register: "in-situ",
    product: { name: "Washable pet pad", description: "A quilted washable pet pad in a soft grey, folded at one corner" },
    business: {
      industry: "pet supplies ecommerce",
      description: "Sells washable pet pads and crate liners online",
      audience: "Dog owners 30 to 55 with a puppy or an older dog",
    },
    angle: {
      label: "Wash it instead of binning it",
      hook: "Three hundred washes, no landfill",
      buyer_reason: "They are throwing away disposable pads twice a day",
      awareness: "solution_aware",
    },
    headline: "300 WASHES.",
    callouts: ["MACHINE WASHABLE", "LEAK PROOF"],
    cta: "SHOP PADS",
    brand: { colors: ["#4A5A6B", "#EFE9DF", "#8FAE7C"] },
  },
  {
    id: "fashion",
    register: "UGC",
    product: { name: "Linen blazer", description: "An unstructured oatmeal linen blazer" },
    business: {
      industry: "apparel ecommerce",
      description: "Sells a small seasonal range of linen tailoring online",
      audience: "Adults 30 to 50 who want one jacket that works in heat",
    },
    angle: {
      label: "The jacket for a hot room",
      hook: "Tailored enough for the meeting, cool enough for August",
      buyer_reason: "Their only blazer is unwearable from June to September",
      awareness: "unaware",
    },
    headline: "TAILORED. STILL COOL.",
    callouts: ["EUROPEAN LINEN", "UNLINED"],
    cta: "SHOP LINEN",
    brand: { colors: ["#8A7A63", "#F4EFE5", "#2F3A34"] },
  },
];

// ⚠️ A SECOND GATE, BECAUSE renderCreativeChecked's FIRST ONE IS BLIND HERE.
// inspectAdImage only states who the advertiser is when one is passed
// (inspectAdImage.js:175), and everything on this page is an invented business
// with no name. With that line absent, `foreign_brand` cannot tell the
// advertiser's own mark from a stranger's, so it passes anything lettered.
//
// Measured 2026-08-30, first run: all six frames passed the gate clean, and a
// transcription of the same six found "adidas" on a garment in the gym ad,
// "ASCENT" three times plus "TRAILGEAR" on the shoe, and "CITRUS GROVE®" on the
// soda can — an invented company carrying a registered-trademark symbol. Three
// of six, none flagged.
//
// So this asks a plain question the schema cannot dodge: transcribe every piece
// of text in the frame. A wordmark either appears in that list or it does not.
const textAudit = z.object({
  all_text: z.array(z.string()).describe("Every piece of text visible, verbatim, including small text on packaging, labels, signage and clothing"),
  // ⚠️ BOOLEAN FIRST, NAME SECOND. Asked for a nullable STRING verdict, the model
  // answers in prose — "No brand name is clearly visible" is a non-null string,
  // so every clean frame reads as a finding. A boolean cannot be answered that
  // way. (Cost four false rejections before it was written this way.)
  has_foreign_or_invented_lettering: z.boolean()
    .describe("true ONLY for a brand name, or invented/partial/unreadable lettering, appearing ON a depicted product, label, sign or garment. The ad's OWN approved copy is listed in the request and is never a finding, wherever it appears. A generic product descriptor such as 'PREBIOTIC SODA' is not a brand."),
  mark_text: z.string().nullable().describe("The exact offending lettering when the boolean is true. Otherwise null."),
  garbled: z.boolean().describe("true if any text in the frame is misspelled or malformed"),
});

// ⚠️ THE AD'S OWN COPY HAS TO BE HANDED TO THE AUDITOR OR IT REPORTS IT.
// Without this the gate rejected three consecutive gym frames for the wordmark
// "COACHED" — which is one of the ad's own callouts, set exactly where it was
// asked to be. An auditor that does not know what the ad is supposed to say
// cannot tell a leak from the copy. inspectAdImage passes the headline for the
// same reason; this passes the whole approved set.
async function auditText(fileRel, ad) {
  const ownCopy = [ad.headline, ...(ad.callouts || []), ad.cta].filter(Boolean);
  const b64 = fs.readFileSync(path.join(ROOT, fileRel)).toString("base64");
  const r = await generateObjectWithFallback("chat", {
    schema: textAudit,
    messages: [{ role: "user", content: [
      { type: "text", text: [
        "Inspect this advertisement.",
        "",
        `The ad's own approved copy is: ${ownCopy.map((c) => `"${c}"`).join(", ")}.`,
        "That copy belongs in the frame and is never a finding, wherever it is set.",
        "",
        "Transcribe every piece of text you can see, including small text on packaging,",
        "labels, signs and clothing. Then say whether any OTHER lettering appears on a",
        "depicted product, label, sign or garment — a brand name, or invented, partial",
        "or unreadable text.",
      ].join("\n") },
      { type: "image", image: `data:image/webp;base64,${b64}` },
    ]}],
    unmetered: "landing asset audit",
  });
  return r.object || r;
}

const save = async (url, rel) => {
  const abs = path.join(ROOT, rel);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  const raw = Buffer.from(await (await fetch(url)).arrayBuffer());
  const out = await sharp(raw).resize(W, H, { fit: "cover" }).webp({ quality: 82 }).toBuffer();
  fs.writeFileSync(abs, out);
  return (out.length / 1024).toFixed(0);
};

const force = process.argv.includes("--force");
const onlyArg = process.argv.find((a) => a.startsWith("--only="));
const only = onlyArg ? new Set(onlyArg.slice(7).split(",")) : null;

const results = [];

for (const ad of ADS) {
  if (only && !only.has(ad.id)) continue;
  const rel = `${OUT}/ad-${ad.id}.webp`;
  if (!force && !only && fs.existsSync(path.join(ROOT, rel))) {
    console.log(`${ad.id} ... exists, skipping (use --force to redraw)`);
    continue;
  }

  // ⚠️ UP TO THREE ATTEMPTS, AND THE LOOP IS AROUND THE WHOLE THING INCLUDING
  // ART DIRECTION. A wordmark is not a rendering wobble the same prompt will
  // shake off — the scene asked for a can, and a can gets a label. Re-directing
  // gives the art director another go at a composition where the label is not
  // the hero, which is what actually clears it. `replacingDirection` carries the
  // previous attempt so it does not simply redraw the same frame.
  const MAX_ATTEMPTS = 3;
  let placed = null;
  let previousDirection = null;

  for (let attempt = 1; attempt <= MAX_ATTEMPTS && !placed; attempt += 1) {
    process.stdout.write(`${ad.id} [${ad.register}] try ${attempt} ... `);

    const direction = await artDirectAd({
      product: ad.product || null,
      business: ad.business,
      angle: ad.angle,
      headline: ad.headline,
      callouts: ad.callouts || [],
      cta: ad.cta,
      brand: ad.brand,
      assignedRegister: ad.register,
      productImageUrls: [],
      brandMark: null,
      frameShape: "square",
      allowPersonIdentity: false,
      allowTestimonial: false,
      ...(previousDirection ? { replacingDirection: previousDirection } : {}),
    });

    if (!direction?.prompt) {
      console.log("ART DIRECTION FAILED");
      continue;
    }
    previousDirection = direction.summary || null;

    const r = await renderCreativeChecked({
      advertiser: null,
      headline: ad.headline,
      meter: null,
      renderArgs: {
        intent: "scene",
        approvedPrompt: direction.prompt,
        imageUrls: [],
        ctx: null,
        aspectRatio: "4:5",
        needsText: true,
        destination: { kind: "raw" },
      },
    });

    if (!r?.ok || !r?.url) {
      console.log(`RENDER FAILED — ${r?.error || "no url"}`);
      continue;
    }

    // Written to a staging name so a rejected attempt never overwrites the
    // asset that is currently live and working.
    const staged = `${OUT}/.staging-${ad.id}.webp`;
    const kb = await save(r.url, staged);
    const audit = await auditText(staged, ad);

    if (audit.has_foreign_or_invented_lettering || audit.garbled) {
      console.log(
        `REJECTED — ${audit.garbled ? "garbled text" : `lettering "${audit.mark_text}"`}`,
      );
      if (attempt === MAX_ATTEMPTS) {
        results.push({
          id: ad.id, register: ad.register, failed: "wordmark",
          lastWordmark: audit.mark_text, allText: audit.all_text,
        });
      }
      continue;
    }

    fs.renameSync(path.join(ROOT, staged), path.join(ROOT, rel));
    console.log(`ok ${kb}KB  clean  text=${JSON.stringify(audit.all_text)}`);
    placed = {
      id: ad.id, register: ad.register, kb, attempts: attempt,
      gateUsable: r.inspection?.usable ?? null,
      gateDefects: r.inspection?.defects || [],
      gateRetried: Boolean(r.retried),
      allText: audit.all_text,
    };
  }

  // Clean up any staging file the last rejected attempt left behind.
  const stagedAbs = path.join(ROOT, `${OUT}/.staging-${ad.id}.webp`);
  if (fs.existsSync(stagedAbs)) fs.unlinkSync(stagedAbs);

  if (placed) results.push(placed);
}

fs.writeFileSync(
  path.join(ROOT, OUT, "gen-report.json"),
  JSON.stringify(results, null, 2) + "\n",
);

const built = results.filter((r) => !r.failed);
const failed = results.filter((r) => r.failed);
console.log(`\n${built.length} placed, ${failed.length} failed`);
console.log(`  needed more than one attempt: ${built.filter((r) => r.attempts > 1).map((r) => `${r.id}(${r.attempts})`).join(", ") || "none"}`);
console.log(`  product gate fired on: ${built.filter((r) => r.gateRetried).map((r) => r.id).join(", ") || "none"}`);
// ⚠️ A `wordmark` FAILURE MEANS THE OLD ASSET IS STILL IN PLACE. Nothing was
// overwritten, so the page keeps working; this is a to-do, not a broken build.
failed.forEach((r) => console.log(`  FAILED ${r.id}: ${r.failed}${r.lastWordmark ? ` — kept inventing "${r.lastWordmark}"` : ""}`));
