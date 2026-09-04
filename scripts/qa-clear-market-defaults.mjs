/**
 * QA cleanup — remove the `market` key that save_market_preferences wrote to
 * business_profiles.campaign_defaults during testing.
 *
 * Needed because a leftover `{tax:{inclusive:true,rate_pct:19}}` on a real
 * profile silently nets 19% off every future break-even. Same @blot.dev guard
 * as the currency script.
 *
 *   npx vite-node --config vitest.config.js scripts/qa-clear-market-defaults.mjs -- --user <uuid>
 */

import "dotenv/config";
import { createClient } from "@supabase/supabase-js";

const argv = process.argv.slice(2);
const i = argv.indexOf("--user");
const userId = i !== -1 ? argv[i + 1] : null;
if (!userId) { console.error("need --user <uuid>"); process.exit(1); }

const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SECRET_KEY);

const { data: userRes } = await db.auth.admin.getUserById(userId);
const email = userRes?.user?.email || "";
if (!email.endsWith("@blot.dev")) {
  console.error(`REFUSING: ${email} is not a @blot.dev test account.`);
  process.exit(1);
}

const { data: bp, error } = await db
  .from("business_profiles")
  .select("id, campaign_defaults")
  .eq("user_id", userId)
  .maybeSingle();
if (error) { console.error("read failed:", error.message); process.exit(1); }
if (!bp) { console.error("no business profile"); process.exit(1); }

const defaults = { ...(bp.campaign_defaults || {}) };
console.log("before:", JSON.stringify(defaults));
delete defaults.market;

const { error: wErr } = await db
  .from("business_profiles")
  .update({ campaign_defaults: defaults })
  .eq("user_id", userId);
if (wErr) { console.error("write failed:", wErr.message); process.exit(1); }
console.log("after :", JSON.stringify(defaults));
console.log(`cleared market defaults for ${email}`);
