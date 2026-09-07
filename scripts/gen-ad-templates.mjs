// One-off: the ad template library, generated per industry.
//
// ⚠️ THIS RUNS THE PRODUCTION ART DIRECTOR, NOT A LIST OF IMAGE PROMPTS. Same
// pair of calls a real campaign build makes — brief -> artDirectAd() ->
// generateImage() — so each template's card can name the shot it is and be
// telling the truth. That is the whole difference between this and a swipe file:
// a picture scraped off the Ad Library is evidence about somebody else, while a
// frame produced by the register named on its own card is evidence about what
// happens when the owner picks it. Hand-writing 180 image prompts would look
// identical and prove nothing.
//
// ⚠️ IT STOPS SHORT OF renderCreative, WHICH IS THE ONE DEVIATION. In the product
// renderCreative is the single door to fal because it holds the approval gate and
// the credit meter; here there is no user, no conversation and no balance, and
// the approval is the owner running this script. gen-gallery.mjs makes the same
// call for the same reason. Do not copy the shortcut into anything with a user on
// the other end.
//
// ⚠️ TEXT-TO-IMAGE, BECAUSE THERE IS NO PRODUCT PHOTO. `productImageUrls: []` puts
// artDirectAd on its productless branch: the prompt describes the whole frame and
// the identity lock is dropped. Correct for invented businesses, and also the
// path a real advertiser hits before uploading anything.
//
// Run: npx vite-node --config vitest.config.js scripts/gen-ad-templates.mjs
//        [--force] [--industry=home_living] [--only=home-living-01,home-living-02]
//        [--limit=3] [--dry]
import "dotenv/config";
import dotenv from "dotenv";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { artDirectAd } from "@/lib/ai/agents/blot/creativePhase/generation/artDirectAd";
import { generateImage } from "@/services/fal/generateImage";
import { TEMPLATES, SHOT_LABELS } from "./template-briefs/index.mjs";

dotenv.config({ path: ".env.local", override: true });

const ROOT = process.cwd();
const OUT = "public/ad-templates";
const MANIFEST = "src/content/adTemplates.json";

const arg = (name) => process.argv.find((a) => a.startsWith(`--${name}=`))?.split("=")[1];
const force = process.argv.includes("--force");
const dry = process.argv.includes("--dry");
const industry = arg("industry");
const only = arg("only") ? new Set(arg("only").split(",")) : null;
const limit = arg("limit") ? Number(arg("limit")) : null;

// ⚠️ RESIZE BY WIDTH ONLY. The grid is masonry and a template's ratio is part of
// what the owner is picking — a 4:5 forced into a square is a different ad. Fal
// hands back roughly 1MB a frame; 720 wide covers a 2x display at the ~360px
// these cards render at, and lands around 50KB of webp.
const save = async (url, rel) => {
  const abs = path.join(ROOT, rel);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  const raw = Buffer.from(await (await fetch(url)).arrayBuffer());
  const out = await sharp(raw).resize({ width: 720 }).webp({ quality: 80 }).toBuffer();
  fs.writeFileSync(abs, out);
  return { rawKb: raw.length / 1024, outKb: out.length / 1024 };
};

async function buildOne(t) {
  const rel = `${OUT}/${t.id}.webp`;
  if (!force && fs.existsSync(path.join(ROOT, rel))) {
    console.log(`${t.id} ... exists, skipping`);
    return { id: t.id, skipped: true };
  }

  const direction = await artDirectAd({
    product: t.product || null,
    business: t.business,
    angle: t.angle,
    headline: t.headline,
    callouts: t.callouts || [],
    cta: t.cta,
    brand: t.brand,
    assignedRegister: t.register,
    productImageUrls: [],
    // ⚠️ NEVER A BRAND MARK. Every business in template-briefs/ is invented, so a
    // name set in type is a fake company published in the product — and a name we
    // made up may belong to somebody real. The frames carry a headline, callouts
    // and a CTA, which are claims about a category rather than about a company.
    brandMark: null,
    // "square" covers both 1:1 and 4:5 — "vertical" means a 9:16 video seed
    // frame, which is not what a static feed ad is. The actual ratio is set on
    // generateImage below.
    frameShape: "square",
    // ⚠️ FALSE ON EVERY TEMPLATE. These are the gates on shots that claim a
    // specific human IS the business, and on quoting a customer. A generated
    // practitioner presented as somebody's plumber is a person who does not
    // exist; a generated quote is an invented review. Anonymous humans are
    // untouched — "payoff in use", "the work being done", "UGC" and "the
    // customer's moment" all still render people.
    allowPersonIdentity: false,
    allowTestimonial: false,
  });

  if (!direction?.prompt) throw new Error("art direction returned nothing");
  if (dry) {
    console.log(`${t.id} ... DRY  [${t.register}]  ${direction.prompt.slice(0, 120)}...`);
    return { id: t.id, prompt: direction.prompt, dry: true };
  }

  const r = await generateImage({
    instruction: direction.prompt,
    aspectRatio: t.aspect,
    // Every frame carries a headline and a CTA, so this routes to a model that
    // can actually set type. Without it the words come back as letter-shaped mush.
    needsText: true,
  });
  if (!r.ok) throw new Error(r.error || "generation failed");

  const { rawKb, outKb } = await save(r.url, rel);
  console.log(`${t.id} ... ok  [${t.register}]  ${rawKb.toFixed(0)}KB -> ${outKb.toFixed(0)}KB`);
  return { id: t.id, prompt: direction.prompt, summary: direction.summary };
}

let queue = TEMPLATES;
if (industry) queue = queue.filter((t) => t.industry === industry);
if (only) queue = queue.filter((t) => only.has(t.id));
if (limit) queue = queue.slice(0, limit);

// Three at a time: each template is an LLM call and then an image call, so a long
// queue in sequence is an afternoon and the whole queue at once is a rate limit.
const CONCURRENCY = 3;
const results = [];
for (let i = 0; i < queue.length; i += CONCURRENCY) {
  const batch = queue.slice(i, i + CONCURRENCY);
  const settled = await Promise.allSettled(batch.map(buildOne));
  settled.forEach((s, n) => {
    if (s.status === "fulfilled") results.push(s.value);
    else console.log(`${batch[n].id} ... FAILED  ${s.reason?.message || s.reason}`);
  });
}

// ⚠️ THE MANIFEST IS BUILT FROM DISK, NOT FROM THE QUEUE. A template whose
// generation failed, or that has not been run yet, must not appear in the panel
// as a broken image — so a frame is in the library only once its bytes exist.
// This also makes the script resumable: rerun it and the manifest grows.
if (!dry) {
  const items = TEMPLATES
    .filter((t) => fs.existsSync(path.join(ROOT, `${OUT}/${t.id}.webp`)))
    .map((t) => ({
      id: t.id,
      industry: t.industry,
      aspect: t.aspect,
      // The register in plain words. This is what the card shows, and it is the
      // reason the library reads as art direction rather than as stock.
      shot: SHOT_LABELS[t.register],
      // The register id itself, kept so picking a template can carry its shot
      // into a build rather than only handing the model a picture.
      register: t.register,
      alt: t.alt,
    }));
  fs.writeFileSync(path.join(ROOT, MANIFEST), JSON.stringify(items, null, 2) + "\n");
  console.log(`\nmanifest: ${items.length} templates in ${MANIFEST}`);

  // The prompts the art director actually wrote, kept next to the images. Not
  // read by anything — it is here so the next person can see what produced a
  // frame they want to change without re-running the LLM call to find out.
  const built = results.filter((r) => r.prompt);
  if (built.length) {
    fs.writeFileSync(path.join(ROOT, OUT, "prompts.json"), JSON.stringify(built, null, 2) + "\n");
  }
}

const ok = results.filter((r) => r.prompt && !r.skipped).length;
const skipped = results.filter((r) => r.skipped).length;
console.log(`${ok} built, ${skipped} skipped, ${queue.length - results.length} failed`);
