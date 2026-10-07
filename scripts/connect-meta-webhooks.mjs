/**
 * One-time: connect every ad account that was linked BEFORE 2026-10-07 to our app, so Meta
 * sends its webhooks for them. New connects do this on their own (webhookSubscription.js).
 *
 *   npx vite-node --config vitest.config.js scripts/connect-meta-webhooks.mjs           # list only
 *   npx vite-node --config vitest.config.js scripts/connect-meta-webhooks.mjs --apply   # connect
 *
 * Lists first by default and changes nothing. With --apply it makes one Meta call per account
 * (POST /act_{id}/subscribed_apps) with that owner's saved token. That call only asks Meta to
 * send Blot notifications. It changes nothing on the owner's ads. Safe to run twice.
 */

import { config as loadEnv } from "dotenv";
loadEnv({ path: ".env.local" });

const { createAdminClient } = await import("@/services/database/admin");
const { connectAccountsForWebhooks } = await import("@/services/integrations/meta/webhookSubscription");

const apply = process.argv.includes("--apply");
const admin = createAdminClient();

const { data: rows, error } = await admin.from("user_integrations")
  .select("id, user_id, ad_account_id, access_token, metadata")
  .eq("platform", "meta").eq("is_active", true).not("ad_account_id", "is", null);
if (error) throw new Error(error.message);

const emails = new Map();
for (const id of new Set(rows.map((r) => r.user_id))) {
  emails.set(id, (await admin.auth.admin.getUserById(id)).data?.user?.email || id);
}

console.log(`${rows.length} linked ad account(s):`);
for (const r of rows) {
  const state = r.metadata?.webhooks_connected_at ? `connected ${r.metadata.webhooks_connected_at}` : r.metadata?.webhooks_error ? `failed: ${r.metadata.webhooks_error}` : "not connected";
  console.log(`  ${emails.get(r.user_id)}  ${r.ad_account_id}  ${r.metadata?.ad_account_name || ""}  (${state})`);
}

if (!apply) {
  console.log("\nList only. Run again with --apply to connect them.");
  process.exit(0);
}

const { connected, failed } = await connectAccountsForWebhooks(admin, rows);
console.log(`\nConnected ${connected.length}: ${connected.join(", ") || "none"}`);
for (const f of failed) console.log(`Not connected ${f.id}: ${f.error}`);
