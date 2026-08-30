// One-off: the twelve ads in the landing gallery.
//
// ⚠️ THIS RUNS THE PRODUCTION ART DIRECTOR, NOT A LIST OF IMAGE PROMPTS. Each
// tile goes brief -> artDirectAd() -> generateImage(), which is the same pair of
// calls a real campaign build makes; artDirectAd resolves the business type,
// picks the register's guidance out of businessTypeRegisters.js, writes the
// scene with an LLM and assembles the final string. The section's whole claim is
// "this is what Blot makes for a business like yours", and hand-writing twelve
// image prompts would have made that claim false while looking identical.
//
// ⚠️ IT STOPS SHORT OF renderCreative, AND THAT IS THE ONE DEVIATION. In the
// product renderCreative is the single door to fal, because it holds the
// approval gate (a prompt no human has approved must never render) and the
// credit meter. Neither has meaning here: there is no user, no conversation and
// no credit balance, and the "approval" is the owner running this script. So it
// calls generateImage directly, exactly as gen-showcase-assets.mjs does. Do not
// copy this shortcut into anything with a user on the other end of it.
//
// ⚠️ TEXT-TO-IMAGE, BECAUSE THERE IS NO PRODUCT PHOTO. `productImageUrls: []` is
// what puts artDirectAd on its productless branch — the prompt has to describe
// the whole frame rather than edit around real pixels, and the identity lock is
// dropped. That is the correct path for invented businesses, and it is also the
// path a real advertiser hits before they have uploaded anything.
//
// Run: npx vite-node --config vitest.config.js scripts/gen-gallery.mjs [--force] [--only=id,id]
import "dotenv/config";
import dotenv from "dotenv";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { artDirectAd } from "@/lib/ai/agents/blot/creativePhase/generation/artDirectAd";
import { generateImage } from "@/services/fal/generateImage";
import { GALLERY_BRIEFS } from "./gallery-briefs.mjs";
import { GALLERY } from "@/content/gallery";

dotenv.config({ path: ".env.local", override: true });

const ROOT = process.cwd();
const OUT = "public/landing/gallery";

// ⚠️ THE TWO LISTS ARE CHECKED, NOT TRUSTED. The briefs live in scripts/ and the
// captions live in src/content/gallery.js, which is what keeps a few kilobytes of
// prompt material out of the page bundle. The cost of that split is that they can
// drift, and the failure is silent and ugly: the page renders a caption over a
// missing image, or an image nobody ever wrote a caption for. Same ids, same
// order, or nothing generates.
const briefIds = GALLERY_BRIEFS.map((b) => b.id).join(",");
const contentIds = GALLERY.items.map((i) => i.id).join(",");
if (briefIds !== contentIds) {
  console.error("gallery-briefs.mjs and src/content/gallery.js disagree.");
  console.error("  briefs : " + briefIds);
  console.error("  content: " + contentIds);
  process.exit(1);
}

// ⚠️ 760px WIDE, WHICH IS THE SAME CALL gen-canvas-variants.mjs MAKES. Fal hands
// back roughly 1MB per frame and these render about 200px tall in the marquee.
// Twelve raw frames would be 12MB of landing page for a strip a reader watches
// slide past; 760 covers a 2x display at any size this section will ever use.
const save = async (url, rel) => {
  const abs = path.join(ROOT, rel);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  const raw = Buffer.from(await (await fetch(url)).arrayBuffer());
  const out = await sharp(raw).resize(760, 950, { fit: "cover" }).webp({ quality: 80 }).toBuffer();
  fs.writeFileSync(abs, out);
  return { rawKb: raw.length / 1024, outKb: out.length / 1024 };
};

const force = process.argv.includes("--force");
const onlyArg = process.argv.find((a) => a.startsWith("--only="));
const only = onlyArg ? new Set(onlyArg.slice(7).split(",")) : null;

// ⚠️ THREE AT A TIME. Each tile is an LLM call and then an image call, so twelve
// in sequence is minutes of waiting and twelve at once is a rate limit. Three
// keeps the whole run under a couple of minutes without tripping anything.
const CONCURRENCY = 3;

async function buildOne(brief) {
  const rel = `${OUT}/${brief.id}.webp`;
  if (!force && fs.existsSync(path.join(ROOT, rel))) {
    console.log(`${brief.id} ... exists, skipping`);
    return { id: brief.id, skipped: true };
  }

  const direction = await artDirectAd({
    product: brief.product || null,
    business: brief.business,
    angle: brief.angle,
    headline: brief.headline,
    callouts: brief.callouts || [],
    cta: brief.cta,
    brand: brief.brand,
    assignedRegister: brief.register,
    // No product photo: text-to-image, no identity lock. See the header.
    productImageUrls: [],
    // ⚠️ NEVER A BRAND MARK. Every business in gallery-briefs.mjs is invented, so
    // asking the art director to set a name in type would put a fake company on
    // the page. The frames carry a headline, callouts and a CTA instead.
    brandMark: null,
    // "square" rather than "vertical": vertical means a 9:16 video seed frame,
    // and 4:5 is the static feed ad this gallery is showing. Of the two the
    // square brief is the one whose framing guidance actually fits.
    frameShape: "square",
    // ⚠️ FALSE ON EVERY TILE, INCLUDING THE SERVICE ONES. This is the gate on
    // shots that claim a specific human IS the business — "the person", "founder
    // / talking head". A generated owner standing in a generated shop on our own
    // landing page is a person who does not exist being presented as somebody's
    // practitioner, which is the same line the testimonial faces are careful
    // about. Anonymous humans are untouched by this: "the work being done",
    // "payoff in use", "UGC" and "the customer's moment" all still render people.
    allowPersonIdentity: false,
    allowTestimonial: false,
  });

  if (!direction?.prompt) throw new Error("art direction returned nothing");

  const r = await generateImage({
    instruction: direction.prompt,
    aspectRatio: brief.aspect,
    // Every frame carries a headline and a CTA, so this routes to a model that
    // can actually set type. Without it the words come back as letter-shaped mush.
    needsText: true,
  });
  if (!r.ok) throw new Error(r.error || "generation failed");

  const { rawKb, outKb } = await save(r.url, rel);
  console.log(`${brief.id} ... ok  [${brief.register}]  ${rawKb.toFixed(0)}KB -> ${outKb.toFixed(0)}KB`);
  return { id: brief.id, prompt: direction.prompt, summary: direction.summary };
}

const queue = GALLERY_BRIEFS.filter((b) => !only || only.has(b.id));
const results = [];
for (let i = 0; i < queue.length; i += CONCURRENCY) {
  const batch = queue.slice(i, i + CONCURRENCY);
  const settled = await Promise.allSettled(batch.map(buildOne));
  settled.forEach((s, n) => {
    if (s.status === "fulfilled") results.push(s.value);
    else console.log(`${batch[n].id} ... FAILED  ${s.reason?.message || s.reason}`);
  });
}

// The prompts the art director actually wrote, kept next to the images. Not read
// by anything — it is here so the next person can see what produced a frame they
// want to change, without re-running twelve LLM calls to find out.
const built = results.filter((r) => r.prompt);
if (built.length) {
  fs.writeFileSync(
    path.join(ROOT, OUT, "prompts.json"),
    JSON.stringify(built, null, 2) + "\n",
  );
}
console.log(`\n${built.length} built, ${results.length - built.length} skipped, ${queue.length - results.length} failed`);
