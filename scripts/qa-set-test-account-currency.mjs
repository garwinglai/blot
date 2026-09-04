/**
 * QA helper — flip a TEST ad account's cached currency/timezone so the euro
 * rendering path can be exercised in the UI without touching a customer.
 *
 * ⚠️ THIS ONLY CHANGES WHAT BLOT BELIEVES, NOT WHAT META BILLS. The value lives
 * in user_integrations.metadata.ad_account_currency, which is our cached copy of
 * what Meta reported at connect time. The campaign DETAIL page reads the live
 * value from Meta instead (accountStatus.currency), so it will keep showing the
 * real currency. The campaigns list and the panel-level CurrencyProvider read
 * this cached value, so those flip.
 *
 * Reversible: `--currency USD --timezone America/Los_Angeles` puts it back.
 *
 * Usage:
 *   npx vite-node --config vitest.config.js scripts/qa-set-test-account-currency.mjs -- \
 *     --integration <uuid> --currency EUR --timezone Europe/Berlin
 *   # add --dry to preview without writing
 */

import "dotenv/config";
import { createClient } from "@supabase/supabase-js";

const argv = process.argv.slice(2);
const arg = (name, fallback = null) => {
  const i = argv.indexOf(`--${name}`);
  return i !== -1 && argv[i + 1] ? argv[i + 1] : fallback;
};
const DRY = argv.includes("--dry");

const integrationId = arg("integration");
const currency = arg("currency");
const timezone = arg("timezone");

if (!integrationId || !currency) {
  console.error("need --integration <uuid> and --currency <ISO4217>");
  process.exit(1);
}

// Guard: only ever touch an account owned by a blot.dev address. A typo in the
// uuid must not be able to rewrite a paying customer's account.
const ALLOWED_EMAIL_SUFFIX = "@blot.dev";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SECRET_KEY;
if (!url || !key) {
  console.error("missing NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SECRET_KEY in the environment");
  process.exit(1);
}
const db = createClient(url, key);

const { data: row, error: readErr } = await db
  .from("user_integrations")
  .select("id, user_id, ad_account_id, metadata")
  .eq("id", integrationId)
  .maybeSingle();
if (readErr) { console.error("read failed:", readErr.message); process.exit(1); }
if (!row) { console.error("no integration with id", integrationId); process.exit(1); }

const { data: userRes, error: userErr } = await db.auth.admin.getUserById(row.user_id);
if (userErr) { console.error("user lookup failed:", userErr.message); process.exit(1); }
const email = userRes?.user?.email || "";
if (!email.endsWith(ALLOWED_EMAIL_SUFFIX)) {
  console.error(`REFUSING: ${email} is not a ${ALLOWED_EMAIL_SUFFIX} test account.`);
  process.exit(1);
}

const before = {
  currency: row.metadata?.ad_account_currency ?? null,
  timezone: row.metadata?.ad_account_timezone ?? null,
};
const next = { ...(row.metadata || {}), ad_account_currency: currency };
if (timezone) next.ad_account_timezone = timezone;

console.log(`account : ${row.metadata?.ad_account_name} (${row.ad_account_id})`);
console.log(`owner   : ${email}`);
console.log(`before  : ${before.currency} / ${before.timezone}`);
console.log(`after   : ${currency} / ${timezone || before.timezone}`);

if (DRY) { console.log("\n--dry, nothing written"); process.exit(0); }

const { error: writeErr } = await db
  .from("user_integrations")
  .update({ metadata: next })
  .eq("id", integrationId);
if (writeErr) { console.error("write failed:", writeErr.message); process.exit(1); }
console.log("\nwritten. revert with:");
console.log(`  --integration ${integrationId} --currency ${before.currency} --timezone ${before.timezone}`);
