/**
 * Connect an ad account to our app so Meta sends its webhooks (rejected ads, delivery stopped).
 *
 * ⚠️ WITHOUT THIS, META SENDS NOTHING, however the App Dashboard is set up. Subscribing the app to
 * ad_account fields there is half of it. Each ad account must also be connected, one call per
 * account, with a token from someone who can manage it (ads_management). Nothing made this call
 * until 2026-10-07, which is why /api/webhooks/meta had never received an event.
 *
 * Fail-soft: a refusal (the owner isn't an admin on the account, say) never breaks connecting
 * Meta. That owner still gets the hourly spend watch. The outcome is saved on the integration
 * row's metadata (`webhooks_connected_at` / `webhooks_error`) so it can be seen and retried.
 */

import { createMetaClient } from "./oauth";

const act = (id) => (String(id).startsWith("act_") ? String(id) : `act_${id}`);

/** @returns {Promise<{ ok: boolean, error?: string }>} */
export async function subscribeAdAccount(accessToken, adAccountId) {
  try {
    const body = process.env.META_APP_ID ? { app_id: process.env.META_APP_ID } : {};
    const res = await createMetaClient(accessToken).request(`/${act(adAccountId)}/subscribed_apps`, { method: "POST", body });
    return res?.success === false ? { ok: false, error: "Meta said no" } : { ok: true };
  } catch (err) {
    return { ok: false, error: err?.message || "failed" };
  }
}

/**
 * Connect every ad account in these integration rows, and record each outcome on its row.
 * @param {object[]} rows  user_integrations rows: { id, ad_account_id, access_token }
 * @returns {Promise<{ connected: string[], failed: { id: string, error: string }[] }>}
 */
export async function connectAccountsForWebhooks(supabase, rows, { now = new Date() } = {}) {
  const usable = (rows || []).filter((r) => r?.ad_account_id && r?.access_token);
  const results = await Promise.all(usable.map(async (r) => ({ row: r, ...(await subscribeAdAccount(r.access_token, r.ad_account_id)) })));
  const connected = [];
  const failed = [];
  for (const { row, ok, error } of results) {
    const patch = ok
      ? { webhooks_connected_at: now.toISOString(), webhooks_error: null }
      : { webhooks_error: error };
    // Re-read first: the caller may have just rewritten this row's metadata (refresh-accounts
    // does), and the copy it handed us would undo that.
    const { data: fresh } = await supabase.from("user_integrations").select("metadata").eq("id", row.id).maybeSingle();
    const { error: saveError } = await supabase.from("user_integrations")
      .update({ metadata: { ...(fresh?.metadata || {}), ...patch } }).eq("id", row.id);
    if (saveError) console.warn("[meta:webhooks] could not record outcome:", saveError.message);
    if (ok) connected.push(row.ad_account_id);
    else failed.push({ id: row.ad_account_id, error });
  }
  if (failed.length) console.warn("[meta:webhooks] some accounts not connected:", JSON.stringify(failed));
  return { connected, failed };
}
