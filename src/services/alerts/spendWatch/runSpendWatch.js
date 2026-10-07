/**
 * The hourly spend check: every live campaign with a daily agent (see watchedCampaigns for
 * exactly which), every ad account its owner connected, critical problems only. No AI, and it
 * spends no credits, but it is a paid feature: no credits or no plan, no alerts.
 *
 * One owner's failure never stops the rest. An account Meta did not answer for is skipped
 * whole: its open alerts stay open rather than being marked fixed on no evidence.
 */

import { fetchAccountSnapshot } from "./fetchAccountSnapshot";
import { detectProblems } from "./detectProblems";
import { deliverAlerts } from "./deliverAlerts";
import { watchedCampaignsByOwner } from "./watchedCampaigns";

const OWNERS_AT_ONCE = 5;

/** @returns {Promise<{ sent: number, cleared: number, accounts: number, errors: string[] }>} */
export async function watchOwner(admin, userId, metaCampaignIds, { now = new Date(), fetchSnapshot = fetchAccountSnapshot } = {}) {
  // One row per connected ad account (see project_meta_multi_account_model).
  const { data: rows } = await admin.from("user_integrations").select("ad_account_id, access_token")
    .eq("user_id", userId).eq("platform", "meta").eq("is_active", true).not("ad_account_id", "is", null);

  const problems = [];
  const checked = new Set();
  const errors = [];
  let accounts = 0;
  for (const row of rows || []) {
    if (!row.access_token) continue;
    try {
      const snap = await fetchSnapshot(row.access_token, row.ad_account_id, metaCampaignIds, now);
      // An account holding none of this owner's live Blot campaigns isn't ours to watch.
      if (!snap.campaigns.length) continue;
      accounts++;
      checked.add(String(snap.account?.id));
      for (const c of snap.campaigns) {
        checked.add(String(c.id));
        for (const id of c.objectIds || []) checked.add(String(id));
      }
      problems.push(...detectProblems(snap));
    } catch (err) {
      errors.push(`${row.ad_account_id}: ${err?.message}`);
    }
  }
  const { sent, cleared } = await deliverAlerts(admin, userId, problems, checked, { now: now.getTime() });
  return { sent, cleared, accounts, errors };
}

export async function runSpendWatch(admin, { now = new Date() } = {}) {
  const byOwner = await watchedCampaignsByOwner(admin);
  const owners = [...byOwner.entries()];
  const totals = { owners: owners.length, accounts: 0, sent: 0, cleared: 0, errors: [] };
  for (let i = 0; i < owners.length; i += OWNERS_AT_ONCE) {
    const batch = owners.slice(i, i + OWNERS_AT_ONCE);
    const results = await Promise.all(batch.map(([userId, ids]) =>
      watchOwner(admin, userId, ids, { now }).catch((err) => ({ sent: 0, cleared: 0, accounts: 0, errors: [err?.message] }))));
    for (const r of results) {
      totals.accounts += r.accounts;
      totals.sent += r.sent;
      totals.cleared += r.cleared;
      totals.errors.push(...r.errors);
    }
  }
  return totals;
}
