#!/usr/bin/env node
/**
 * copy-lab.mjs — the tight loop for judging ad COPY, the way creative-lab does
 * for ad pictures.
 *
 * Runs the real copy path for N angles and nothing else: buildCreativePhaseContext
 * → generateSingleAd → copyFromGeneratedAd. Every function is imported from
 * production, never re-created, so what prints here is what an advertiser gets.
 *
 * It exists for the wordings. Meta accepts up to 5 bodies and 5 titles per ad
 * and picks between them per impression, so the question this answers is: does
 * the writer produce genuinely different wordings of ONE argument, and does the
 * gate drop the right ones?
 *
 * Usage:
 *   npx vite-node -c scripts/vite.scripts.config.mjs scripts/copy-lab.mjs -- --email garwing@blot.dev
 *   ... --angles 3
 *
 * COST: one chat call per angle. No images.
 */

import "dotenv/config";
import { createClient } from "@supabase/supabase-js";
import { buildBrandKit } from "@/lib/brand/buildBrandKit";
import { buildCreativePhaseContext } from "@/lib/ai/agents/blot/creativePhase/buildCreativePhaseContext";
import { generateSingleAd } from "@/lib/ai/agents/blot/creativePhase/generation/generateSingleAd";
import { copyFromGeneratedAd } from "@/lib/ai/agents/blot/creativePhase/generation/buildCreativeContext";
import { copyWithVariants } from "@/lib/ads/creative/copyVariants";
import { META_LIMITS } from "@/lib/ai/agents/blot/creativePhase/generation/metaLimits";

const arg = (k, d) => {
  const i = process.argv.indexOf(`--${k}`);
  return i > -1 ? process.argv[i + 1] : d;
};
const die = (m) => { console.error(m); process.exit(1); };

const EMAIL = arg("email", "garwing@blot.dev");
const N = Number(arg("angles", 3));

const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SECRET_KEY);
const { data: users } = await supabase.auth.admin.listUsers({ perPage: 200 });
const user = (users?.users || []).find((u) => u.email === EMAIL);
if (!user) die(`No auth user for ${EMAIL}`);

const brandKit = await buildBrandKit(supabase, user.id);
if (!brandKit) die(`No brand kit for ${EMAIL}`);

const { data: plans } = await supabase
  .from("campaign_plans").select("id, plan_data")
  .eq("user_id", user.id).order("created_at", { ascending: false }).limit(1);
const plan = plans?.[0] || null;
if (!plan) die(`No campaign plan for ${EMAIL}`);

const ctx = await buildCreativePhaseContext({ supabase, userId: user.id, brandKit, plan });

// The angles the most recent plan actually committed, so the copy is written
// against a real brief rather than a fixture.
const { data: drafts } = await supabase
  .from("creative_cohort_drafts").select("creatives")
  .eq("plan_id", plan.id).maybeSingle();
const angles = (drafts?.creatives || []).map((c) => c.angle).filter(Boolean).slice(0, N);
if (!angles.length) die(`No angles on the latest draft for ${EMAIL}`);

console.log(`${ctx.business?.name} · ${angles.length} angles · plan ${plan.id.slice(0, 8)}\n`);

const show = (label, texts) => {
  texts.forEach((t, i) => {
    const zone = t.length > META_LIMITS[label]?.display_max ? "!" : " ";
    console.log(`   ${i === 0 ? "▸" : " "}${zone}[${String(t.length).padStart(4)}] ${t}`);
  });
};

for (const angle of angles) {
  const generated = await generateSingleAd({ ctx, angle, adIndex: 0 });
  const agreedHook = angle.hook || null;
  const { dropped } = copyWithVariants({ generated, limits: META_LIMITS, agreedHook });
  const copy = copyFromGeneratedAd(generated, { agreedHook });

  console.log(`\n━━ ${angle.label}`);
  if (agreedHook) console.log(`   hook: "${agreedHook}"`);
  console.log(`  PRIMARY TEXT (${copy.primary_texts.length} shipping)`);
  show("primary_text", copy.primary_texts.map((s) => s.text));
  console.log(`  HEADLINE (${copy.headlines.length} shipping)`);
  show("headline", copy.headlines.map((s) => s.text));
  console.log(`  DESCRIPTION`);
  show("description", copy.descriptions.map((s) => s.text));
  if (dropped.length) {
    console.log("  DROPPED");
    for (const d of dropped) console.log(`     ${d.reason.padEnd(18)} ${d.field}: ${d.text}`);
  }
}
console.log("");
