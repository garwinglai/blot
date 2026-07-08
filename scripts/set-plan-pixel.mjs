#!/usr/bin/env node
/**
 * set-plan-pixel.mjs — dogfood helper.
 * Overwrite a plan's pinned pixel_id (plan-level field only) to exercise the
 * pinned-missing launch gate. Prints before/after.
 *
 * Usage: node scripts/set-plan-pixel.mjs <planId> <pixelId>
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

const supabase = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);

const [planId, pixelId] = process.argv.slice(2);
if (!planId || !pixelId) {
  console.error("Usage: node scripts/set-plan-pixel.mjs <planId> <pixelId>");
  process.exit(1);
}

const { data: plan, error: readErr } = await supabase
  .from("campaign_plans").select("id, plan_data").eq("id", planId).maybeSingle();
if (readErr || !plan) { console.error("plan not found", readErr?.message); process.exit(1); }

console.log("before:", plan.plan_data.pixel_id ?? null);
const { error } = await supabase
  .from("campaign_plans")
  .update({ plan_data: { ...plan.plan_data, pixel_id: pixelId } })
  .eq("id", planId);
if (error) { console.error("update failed:", error.message); process.exit(1); }
console.log("after:", pixelId);
