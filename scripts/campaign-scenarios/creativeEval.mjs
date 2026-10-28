#!/usr/bin/env node
/**
 * The fixed creative test set, run without the chat: each brand's facts go through the real
 * ad-idea brief (the same brief, research block, schema and fact checks the campaign chat uses),
 * then every ad is drawn through the real render. What the chat adds (intake, page audit,
 * pricing, strategy, build) is skipped, because none of it decides what the ads look like, and it
 * is most of what a full harness build costs.
 *
 *   npx vite-node --config vitest.config.js scripts/campaign-scenarios/creativeEval.mjs --out /tmp/eval [--brands blot,local] [--dry]
 *
 * --reuse <earlier out> draws that run's ideas again instead of writing new ones.
 * --write-only stops after the ideas are written and checked (timing the angle step, no drawing).
 * --budget <dollars a day> overrides each brand's budget (the menu's size comes from it).
 *
 * ⚠️ METERED, COMPED. Every model and image call records its cost in credit_ledger (comped: charged
 * to nobody), the ledger the app bills from, and the run prints the total. Before 2026-10-01 these
 * runs were unmetered and their cost was a guess.
 *
 * Writes <out>/<brand>/ads.json and ad<N>.png, plus <out>/summary.json. Needs no dev server.
 */
import fs from "fs";
import { config as loadEnv } from "dotenv";
import { clients } from "./liveSession.mjs";
import { buildBrandKit } from "@/lib/brand/buildBrandKit";
import { buildAdProfile } from "@/lib/ads/creative/v2/adProfile";
import { adWriterPrompt, writeAdIdeas } from "@/lib/ads/creative/v2/writeAdIdeas";
import { ideasInputSchema } from "@/lib/ads/creative/v2/ideaSchema";
import { ideasToOptions, ideaToConcept } from "@/lib/ads/creative/v2/ideasToMenu";
import { menuConcepts } from "@/lib/ads/campaignFlow/angles/menuPicks";
import { checkV2Concepts } from "@/lib/ads/campaignFlow/strategy/checkAdCopy";
import { renderV2Creative } from "@/lib/ads/creative/v2/render/renderV2Creative";
import { writeOwnerIdeas } from "@/lib/ads/creative/v2/writeOwnerIdea";
import { ideaConcepts } from "@/lib/ads/campaignFlow/angles/menuPicks";
import { resolveBrandLogoUrl } from "@/lib/ads/creative/resolveBrandLogo";
import { fetchProductGrounding } from "@/lib/ai/shared/productImages";
import { fontFamilies } from "@/lib/brand/fontFamilies";
import { runWithUsageMeter } from "@/lib/billing/usageContext";
import { meterFor } from "@/lib/billing/credits";
import { findAngles } from "@/lib/ads/creative/v2/findAngles";
import { adsToWrite } from "@/lib/ads/campaignFlow/prompt/phaseBrief";

loadEnv({ path: ".env.local" });
const { admin } = clients(process.env);
const arg = (n, d = null) => { const i = process.argv.indexOf(`--${n}`); return i >= 0 ? process.argv[i + 1] : d; };
const OUT = arg("out");
if (!OUT) throw new Error("--out is required");

// `own`: an idea typed the way an owner types one into the picker, written up by writeOwnerIdea and
// drawn as the last ad, so the owner's path is tested beside Blot's own (dogfood 2026-10-01).
const BRANDS = {
  blot: { email: "garwing@blot.dev", goal: "free trial signups", budget: 4000, own: "Ai that runs your meta ads via chat" },
  northgate: { email: "service-e2e@blot.dev", goal: "booked calls", budget: 4000, own: "show how much creative you get from one shoot day" },
  local: { email: "local-e2e@blot.dev", goal: "free in-home consultation requests", budget: 4000, own: "we text you a photo every evening so you never chase us" },
  unreal: { email: "garwinglai@gmail.com", goal: "online sales", budget: 4000, title: "Dark Chocolate Peanut Butter Cups - Seasonal Box%", own: "a kid in a costume grabs an unreal from a basket on a porch for halloween" },
  allbirds: { email: "research-e2e@blot.dev", goal: "online sales", budget: 4000, productId: "ac828aaa-6113-4046-8ca7-d20de5be2cbe", own: "comfy enough to wear all day without socks" },
};
const wanted = (arg("brands") || Object.keys(BRANDS).join(",")).split(",");
const { data: users } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
const hex = (c) => c?.primary?.[0]?.hex || (Array.isArray(c) ? (c.find((x) => x?.role === "primary") || c[0])?.hex : null) || null;

async function productFor(userId, productId, title = null) {
  let q = admin.from("products").select("id, title, description, product_type, price_cents, aov_cents, margin_percent, product_url, units_sold_30d").eq("user_id", userId);
  q = productId ? q.eq("id", productId) : title ? q.ilike("title", title) : q.eq("selected_for_import", true);
  const { data } = await q.order("created_at", { ascending: true }).limit(1);
  return data?.[0] || null;
}

async function runBrand(key) {
  const b = BRANDS[key];
  const user = users.users.find((u) => u.email === b.email);
  const meter = meterFor({ userId: user.id, supabase: admin }, "creative_eval", { comped: true });
  return runWithUsageMeter(meter, () => runBrandMetered(key, b, user, meter));
}

async function runBrandMetered(key, b, user, meter) {
  const dir = `${OUT}/${key}`;
  fs.mkdirSync(dir, { recursive: true });
  const kit = await buildBrandKit(admin, user.id);
  const row = await productFor(user.id, b.productId, b.title);
  // The profile a chat ad reads (adProfile), with this brand's campaign intake.
  const research = await buildAdProfile({ supabase: admin, userId: user.id, brandKit: kit, productId: row?.id || null, intake: { goal: b.goal, daily_budget_cents: arg("budget") ? Number(arg("budget")) * 100 : b.budget, currency: "USD" } });
  // ⚠️ THE CHAT'S OWN WRITER (writeAdIdeas, 2026-10-02): the same prompt and the same one rewrite
  // propose_angle_options runs, so a round here is what a real campaign gets.
  // --angles: find the angles from the buyer before the writer reads the facts (findAngles.js).
  const tA = Date.now();
  const angles = process.argv.includes("--angles") && !process.argv.includes("--dry") ? await findAngles({ research, count: adsToWrite({ research }).write, meter }) : null;
  if (angles) console.log(`[perf] · ${key} angles found in ${Date.now() - tA}ms`);
  const prompt = adWriterPrompt({ kind: "menu", research, productTitle: row?.title, angles });
  fs.writeFileSync(`${dir}/prompt.txt`, prompt);
  // --dry: write the prompt and stop, before anything is paid for.
  if (process.argv.includes("--dry")) return { brand: key, dry: true, words: prompt.split(/\s+/).length };

  const t0 = Date.now();
  // --reuse <dir>: draw an earlier run's ideas again, so a render change is judged on the same ads.
  const reuse = arg("reuse");
  const earlier = reuse ? JSON.parse(fs.readFileSync(`${reuse}/${key}/ads.json`, "utf8")) : null;
  const check = (ideas) => checkV2Concepts(menuConcepts(ideasToOptions(ideas.ads)), research, { offer: null, typed: "" });
  const written = earlier
    ? { object: { buyer_read: earlier.buyer_read, ads: earlier.ads.map(({ n, option, file, faults_left, seconds, error, ...idea }) => idea) }, firstFaults: [] }
    : await writeAdIdeas({ prompt, schema: ideasInputSchema, check, research, meter });
  const { object } = written;
  const firstRefusals = written.firstFaults;
  const ideaSeconds = Math.round((Date.now() - t0) / 1000);
  const options = ideasToOptions(object.ads);
  const refusals = check(object);
  if (process.argv.includes("--write-only")) {
    const result = { brand: key, idea_seconds: ideaSeconds, first_refusals: firstRefusals, refusals, left: written.faults, ads: object.ads };
    fs.writeFileSync(`${dir}/ads.json`, JSON.stringify(result, null, 1));
    console.log(`${key}: ${object.ads.length} ads written in ${ideaSeconds}s, ${firstRefusals.length} faults at first, ${written.faults.length} left`);
    return result;
  }

  const logoUrl = await resolveBrandLogoUrl(admin, user.id);
  const grounding = row ? await fetchProductGrounding(admin, user.id, row.id).catch(() => null) : null;
  const brand = { name: kit.business_name, color: hex(kit.colors), fonts: fontFamilies(kit.typography) };
  const price = research.sections.product?.price_display;

  // The owner's own idea, through the same write-up the picker now uses, as one more ad in idea shape.
  const ownConcept = b.own && !earlier ? (await writeOwnerIdeas(ideaConcepts([b.own]), { research, productTitle: row?.title, meter }))[0] : null;
  const ownIdea = ownConcept?.design ? {
    from_owner: true, owner_said: b.own, who: "", feel: "", awareness: "", argument: ownConcept.angle, why: "", format: ownConcept.design.format,
    why_it_stops: "", picture: ownConcept.design.picture, on_image_words: ownConcept.hook, build: ownConcept.design.build, image_prompt: ownConcept.design.image_prompt, photo: ownConcept.design.photo,
    headline: ownConcept.draft.headline, primary_text: ownConcept.draft.primary_text, description: ownConcept.draft.description, cta: ownConcept.draft.cta || "",
  } : null;
  const allIdeas = [...object.ads, ...(ownIdea ? [ownIdea] : [])];

  const ads = await Promise.all(allIdeas.map(async (idea, i) => {
    const option = options.find((o) => o.label.trim().toLowerCase() === idea.argument.trim().toLowerCase());
    const ad = {
      label: idea.argument, buyer_reason: idea.why, hook: idea.on_image_words,
      design: ideaToConcept(idea).design,
      headline: idea.headline, primary_text: idea.primary_text, description: idea.description,
    };
    const r0 = Date.now();
    try {
      const out = await renderV2Creative({
        ad, brand, logoUrl, productUrls: grounding?.image_url ? [grounding.image_url] : [], facts: [price], quotes: research.sections.facts?.customer_words || [],
        ctx: { userId: user.id, supabase: admin }, aspectRatio: "4:5", meter, research,
      });
      const url = out.imageResult?.url;
      if (url) fs.writeFileSync(`${dir}/ad${i + 1}.png`, Buffer.from(await (await fetch(url)).arrayBuffer()));
      return { n: i + 1, ...idea, option: option?.label, file: url ? `ad${i + 1}.png` : null, faults_left: out.overflow || [], seconds: Math.round((Date.now() - r0) / 1000) };
    } catch (err) {
      // A bare "fetch failed" hides which request died; undici puts it in the cause.
      const cause = err?.cause ? ` (cause: ${err.cause.code || ""} ${err.cause.message || err.cause})` : "";
      return { n: i + 1, ...idea, error: `${String(err?.message || err)}${cause}`, stack: String(err?.stack || "").split("\n").slice(0, 6).join(" | ") };
    }
  }));
  const result = { brand: key, buyer_read: object.buyer_read, idea_seconds: ideaSeconds, first_refusals: firstRefusals, refusals, ads };
  fs.writeFileSync(`${dir}/ads.json`, JSON.stringify(result, null, 1));
  console.log(`${key}: ${ads.length} ads, ${ads.filter((a) => a.file).length} drawn, ${firstRefusals.length} refused then ${refusals.length} left, ideas ${ideaSeconds}s`);
  return result;
}

const startedAt = new Date().toISOString();
const results = await Promise.all(wanted.map((k) => runBrand(k).catch((err) => ({ brand: k, error: String(err?.message || err) }))));
fs.writeFileSync(`${OUT}/summary.json`, JSON.stringify(results.map((r) => ({ brand: r.brand, error: r.error, ads: r.ads?.length, refusals: r.refusals })), null, 1));
const ids = wanted.map((k) => users.users.find((u) => u.email === BRANDS[k].email)?.id).filter(Boolean);
const { data: spent } = await admin.from("credit_ledger").select("est_cost_usd").in("user_id", ids).gte("created_at", startedAt);
console.log(`spend $${(spent || []).reduce((a, r) => a + Number(r.est_cost_usd || 0), 0).toFixed(2)} (metered, ${spent?.length || 0} ledger rows)`);
console.log("done");
