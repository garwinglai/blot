#!/usr/bin/env node
/**
 * reset-onboarding.mjs
 *
 * Put a user back at step 1 of the onboarding flow so it can be re-tested,
 * WITHOUT deleting any of their data. Flags only.
 *
 * What it touches (all on user_profiles):
 *   1. onboarding_completed      → false   (the gate — (platform)/layout.jsx
 *                                  redirects to /onboarding, and auth/callback
 *                                  routes there on next sign-in)
 *   2. onboarding_completed_at   → null
 *   3. onboarding_state          → null    (useOnboarding falls back to
 *                                  DEFAULT_STATE, i.e. currentStep 1)
 *   4. acquisition_source        → null    (survey answers are write-once via
 *      acquisition_source_other  → null     surveyColumns(), so they must be
 *      ads_managed_by            → null     cleared here to re-answer them)
 *   5. getting_started           → all flags false, dismissed:false,
 *                                  completed_at:null. first_campaign_created
 *                                  is written explicitly false because the
 *                                  GET handler otherwise derives it true from
 *                                  existing campaign_plans rows.
 *
 * What it does NOT touch: campaigns, campaign_plans, conversations,
 * business_profiles, products, assets, user_integrations (Meta stays
 * connected), credits, payments. Nothing is deleted.
 *
 * Consequence: because the brand profile and Meta connection survive, the
 * Connect Meta step renders already-connected and the brand review shows the
 * previously imported business. That is expected for a flags-only reset.
 *
 * Usage:
 *   node scripts/reset-onboarding.mjs                      # defaults to garwinglai@gmail.com
 *   node scripts/reset-onboarding.mjs someone@example.com
 *   node scripts/reset-onboarding.mjs --dry-run
 *
 * Needs SUPABASE_SERVICE_ROLE_KEY in .env.local.
 */

import { createClient } from "@supabase/supabase-js";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const envPath = resolve(__dirname, "..", ".env.local");
const env = Object.fromEntries(
  readFileSync(envPath, "utf8")
    .split("\n")
    .filter((line) => line && !line.startsWith("#") && line.includes("="))
    .map((line) => {
      const idx = line.indexOf("=");
      return [line.slice(0, idx).trim(), line.slice(idx + 1).trim().replace(/^["']|["']$/g, "")];
    }),
);

const SUPABASE_URL = env.NEXT_PUBLIC_SUPABASE_URL;
const SERVICE_KEY = env.SUPABASE_SERVICE_ROLE_KEY;
if (!SUPABASE_URL || !SERVICE_KEY) {
  console.error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local");
  process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SERVICE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const DEFAULT_EMAIL = "garwinglai@gmail.com";

// Mirrors the shape the dev checklist reset writes (api/getting-started/reset).
const FRESH_GETTING_STARTED = {
  brand_kit_reviewed: false,
  assets_uploaded: false,
  products_reviewed: false,
  website_analyzed: false,
  first_campaign_created: false,
  campaign_analyzed: false,
  dismissed: false,
  completed_at: null,
};

async function findUserByEmail(email) {
  // auth.users isn't exposed to PostgREST, so page the admin API. The user base
  // is small enough that a couple of pages always covers it.
  for (let page = 1; page <= 20; page++) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw new Error(`listUsers failed: ${error.message}`);
    const hit = data.users.find((u) => u.email?.toLowerCase() === email.toLowerCase());
    if (hit) return hit;
    if (data.users.length < 200) break;
  }
  return null;
}

async function main() {
  const argv = process.argv.slice(2);
  const dryRun = argv.includes("--dry-run");
  const email = argv.find((a) => !a.startsWith("--")) || DEFAULT_EMAIL;

  const user = await findUserByEmail(email);
  if (!user) {
    console.error(`No auth user found for ${email}`);
    process.exit(1);
  }

  const { data: before, error: readErr } = await supabase
    .from("user_profiles")
    .select("onboarding_completed, onboarding_state, getting_started, acquisition_source, ads_managed_by")
    .eq("user_id", user.id)
    .maybeSingle();
  if (readErr) throw new Error(`Profile read failed: ${readErr.message}`);
  if (!before) {
    console.error(`No user_profiles row for ${email} (${user.id}) — nothing to reset`);
    process.exit(1);
  }

  console.log("Target:", { email, user_id: user.id, mode: dryRun ? "dry-run" : "write" });
  console.log("Before:", {
    onboarding_completed: before.onboarding_completed,
    currentStep: before.onboarding_state?.currentStep ?? null,
    websiteUrl: before.onboarding_state?.websiteUrl ?? null,
    acquisition_source: before.acquisition_source,
    ads_managed_by: before.ads_managed_by,
  });

  if (dryRun) {
    console.log("\n--dry-run: no writes performed.");
    return;
  }

  const { error } = await supabase
    .from("user_profiles")
    .update({
      onboarding_completed: false,
      onboarding_completed_at: null,
      onboarding_state: null,
      acquisition_source: null,
      acquisition_source_other: null,
      ads_managed_by: null,
      getting_started: FRESH_GETTING_STARTED,
      updated_at: new Date().toISOString(),
    })
    .eq("user_id", user.id);
  if (error) throw new Error(`Reset failed: ${error.message}`);

  console.log("✓ onboarding_completed → false (+ completed_at cleared)");
  console.log("✓ onboarding_state → null (flow restarts at step 1)");
  console.log("✓ survey answers cleared (acquisition_source, _other, ads_managed_by)");
  console.log("✓ getting_started flags reset");
  console.log("\nReset complete. Reload the app — you'll be redirected to /onboarding.");
  console.log("Note: Meta stays connected and the brand profile is intact, so the");
  console.log("Connect Meta step shows already-connected and the brand review is prefilled.");
}

main().catch((err) => {
  console.error("Reset failed:", err);
  process.exit(1);
});
