#!/usr/bin/env node
/**
 * Makes the landing page's example ads through the real v2 path: the one writer (writeAdIdeas,
 * kind "chat", the brief a chat ad gets) writes each ad from its business, then renderV2Creative
 * draws it (photo, HTML layout, checks, review, redraws). The same calls creativeEval makes.
 *
 *   npx vite-node --config vitest.config.js scripts/landing-ads/gen.mjs --out <dir> [--only gallery/bedding-in-use,hero/ad-gym] [--install]
 *
 * Writes <out>/<path>.png and <out>/results.json. --install converts the PNGs to webp at each
 * slot's size into public/landing. Metered and comped to the account below.
 */
import fs from "fs";
import path from "path";
import { createRequire } from "module";
import { config as loadEnv } from "dotenv";
import { clients } from "../campaign-scenarios/liveSession.mjs";
import { BUSINESSES } from "./businesses.mjs";
import { ADS, PRODUCT_SHOTS } from "./ads.mjs";
import { adWriterPrompt, writeAdIdeas } from "@/lib/ads/creative/v2/writeAdIdeas";
import { chatIdeasSchema } from "@/lib/ads/creative/v2/ideaSchema";
import { ideasToOptions } from "@/lib/ads/creative/v2/ideasToMenu";
import { menuConcepts } from "@/lib/ads/campaignFlow/angles/menuPicks";
import { checkV2Concepts } from "@/lib/ads/campaignFlow/strategy/checkAdCopy";
import { ideaToAd } from "@/lib/ai/agents/blot/imageTools/makeChatAds";
import { renderV2Creative } from "@/lib/ads/creative/v2/render/renderV2Creative";
import { readReference } from "@/lib/ads/creative/v2/reference/readReference";
import { copiesReference } from "@/lib/ads/creative/v2/reference/referenceBrief";
import { renderCreativeChecked } from "@/lib/ai/agents/blot/creativePhase/generation/renderCreativeChecked";
import { uploadToFal } from "@/services/fal/upload";
import { buildBrandSection } from "@/lib/ads/campaignFlow/research/brandSection";
import { buildFactsSection } from "@/lib/ads/campaignFlow/research/factsSection";
import { buildProductSection } from "@/lib/ads/campaignFlow/research/productSection";
import { runWithUsageMeter } from "@/lib/billing/usageContext";
import { meterFor } from "@/lib/billing/credits";

loadEnv({ path: ".env.local" });
const sharp = createRequire(import.meta.url)("sharp");
const { admin } = clients(process.env);
const arg = (n, d = null) => { const i = process.argv.indexOf(`--${n}`); return i >= 0 ? process.argv[i + 1] : d; };
const OUT = arg("out");
if (!OUT) throw new Error("--out is required");
const only = arg("only")?.split(",") || null;
const PUBLIC = "public/landing";

const { data: users } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
const user = users.users.find((u) => u.email === "garwing@blot.dev");
const ctx = { userId: user.id, supabase: admin };
const meter = meterFor(ctx, "landing_ads", { comped: true });

/** The profile the writer reads, built from an invented business the way adProfile builds a real one. */
function researchFor(b) {
  const kit = { business_name: b.name, business_description: b.description, industry: b.industry, target_audience: b.audience, value_props: [], tone_descriptors: ["plain", "friendly"] };
  const rows = Object.entries(b.facts).flatMap(([kind, list]) => list.map((text) => ({ kind, text, source: "owner" })));
  return { gathered_at: new Date().toISOString(), intake: { currency: "USD", goal: b.goal }, sections: { brand: buildBrandSection(kit), facts: buildFactsSection(rows), product: buildProductSection(b.product), history: null } };
}

const uploadFile = async (rel) => uploadToFal(new Blob([await sharp(`${PUBLIC}/${rel}`).png().toBuffer()], { type: "image/png" }));

async function productShot(key) {
  const result = await renderCreativeChecked({
    advertiser: key, textless: true, expectsBrand: false, meter,
    renderArgs: { intent: "scene", approvedPrompt: PRODUCT_SHOTS[key], imageUrls: [], ctx, aspectRatio: "1:1", needsText: false, timeoutMs: 120000, maxRetries: 1 },
  });
  if (!result?.ok) throw new Error(`product shot ${key}: ${result?.error}`);
  return result.url;
}

async function makeAd(spec, shots) {
  const b = BUSINESSES[spec.biz];
  const research = researchFor(b);
  const productUrls = spec.product ? [await uploadFile(spec.product)] : spec.productShot ? [shots[spec.productShot]] : [];
  let reference = null;
  if (spec.reference) {
    const url = await uploadFile(spec.reference);
    reference = { url, mode: "like", read: await readReference(url, { meter }) };
  }
  const prompt = adWriterPrompt({ kind: "chat", research, productTitle: b.product.title, ownerAsked: spec.asked, count: 1, imageOnly: true, reference });
  const check = (o) => [...checkV2Concepts(menuConcepts(ideasToOptions(o.ads)), research, { offer: null, typed: spec.asked }), ...copiesReference(o.ads, reference?.read)];
  const written = await writeAdIdeas({ prompt, schema: chatIdeasSchema(1, { copy: false }), check, meter, repairs: 1 });
  const idea = written.object.ads[0];
  const ad = await ideaToAd(idea, { meter });
  const facts = [research.sections.product?.price_display].filter(Boolean);
  const quotes = b.facts.customer_words || [];
  const brand = { name: b.name, color: b.color, fonts: b.fonts };
  const out = await renderV2Creative({ ad, brand, productUrls, facts, quotes, ctx, aspectRatio: spec.ratio, meter, budgetMs: 240000, reference });
  if (!out.imageResult?.ok) throw new Error(out.imageResult?.error || "no picture");
  const png = Buffer.from(await (await fetch(out.imageResult.url)).arrayBuffer());
  const file = `${OUT}/${spec.out}.png`;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, png);
  return { out: spec.out, biz: spec.biz, asked: spec.asked, idea, faults_left: out.overflow || [], copy_faults: written.faults, file };
}

const startedAt = new Date().toISOString();
const wanted = ADS.filter((a) => !only || only.includes(a.out));
const results = await runWithUsageMeter(meter, async () => {
  const shots = {};
  for (const key of new Set(wanted.map((a) => a.productShot).filter(Boolean))) shots[key] = await productShot(key);
  // A few at a time: each ad holds a Chromium page and several Opus calls.
  const done = [];
  const queue = [...wanted];
  await Promise.all(Array.from({ length: Number(arg("parallel", 6)) }, async () => {
    while (queue.length) {
      const spec = queue.shift();
      const t = Date.now();
      try {
        // One more go on a failure: a page that times out loading its fonts or photo is not the ad's fault.
        const made = await makeAd(spec, shots).catch((err) => { console.log(`retry ${spec.out}: ${err?.message || err}`); return makeAd(spec, shots); });
        done.push({ ...made, seconds: Math.round((Date.now() - t) / 1000) });
        console.log(`ok ${spec.out} ${Math.round((Date.now() - t) / 1000)}s`);
      } catch (err) {
        done.push({ out: spec.out, error: String(err?.message || err) });
        console.log(`FAILED ${spec.out}: ${err?.message || err}`);
      }
    }
  }));
  return done;
});
fs.writeFileSync(`${OUT}/results.json`, JSON.stringify(results, null, 1));

if (process.argv.includes("--install")) {
  for (const spec of ADS) {
    const src = `${OUT}/${spec.out}.png`;
    if (!fs.existsSync(src)) continue;
    await sharp(src).resize(...spec.size, { fit: "cover" }).webp({ quality: 82 }).toFile(`${PUBLIC}/${spec.out}.webp`);
    console.log(`installed ${spec.out}`);
  }
}
const { data: spent } = await admin.from("credit_ledger").select("est_cost_usd").eq("user_id", user.id).gte("created_at", startedAt);
console.log(`spend $${(spent || []).reduce((a, r) => a + Number(r.est_cost_usd || 0), 0).toFixed(2)}`);
// The shared Chromium keeps the process alive after the last ad.
process.exit(0);
