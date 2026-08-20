/**
 * Bring the local `campaigns.status` back in line with Meta.
 *
 * ## Why it exists
 *
 * `campaigns.status` is a COPY of Meta's state, written when Blot pushes or goes
 * live and then never questioned. Pause a campaign in Ads Manager and Blot keeps
 * saying "Live on Meta" — on the plans list, inside the plan, and to anything
 * downstream that reads the row — until an analysis run happens to sync it.
 *
 * The Campaigns page was the only honest surface, and only because it reads Meta
 * directly rather than this table.
 *
 * ## What it deliberately does NOT do
 *
 * ⚠️ IT NEVER IMPORTS. `syncMetaCampaignsToDb` also creates rows for Meta
 * campaigns it has no record of, which is right on the Campaigns page and wrong
 * here: a plan-list read should not invent campaigns as a side effect. This
 * touches only rows that already exist and already carry a Meta id.
 *
 * ## Bounded and fail-open
 *
 * ⚠️ A LIST THAT DOES NOT LOAD IS WORSE THAN A STATUS THAT IS A MINUTE OLD. Meta
 * being slow, rate-limited or down must not take the plans list with it, so this
 * gives up after `TIMEOUT_MS` and swallows every error — the caller reads the
 * stored status either way.
 */

import { createMetaClient } from "@/services/integrations/meta";
import { normalizeAdAccountId } from "@/services/meta/utils";
import { CAMPAIGN_STATUSES_WITH_ARCHIVED } from "../statusFilters";

/** Long enough for a healthy Graph call, short enough not to be felt as a hang. */
const TIMEOUT_MS = 2500;

/** Meta's effective_status → our four-state vocabulary. */
const STATUS_MAP = {
  ACTIVE: "live",
  PAUSED: "paused",
  ADSET_PAUSED: "paused",
  CAMPAIGN_PAUSED: "paused",
  IN_PROCESS: "paused",
  WITH_ISSUES: "paused",
  ARCHIVED: "completed",
  DELETED: "completed",
};

export async function refreshMetaStatuses(supabase, userId) {
  try {
    return await Promise.race([
      run(supabase, userId),
      new Promise((resolve) => setTimeout(() => resolve({ updated: 0, timedOut: true }), TIMEOUT_MS)),
    ]);
  } catch (e) {
    console.warn("[refreshMetaStatuses] skipped:", e?.message);
    return { updated: 0, error: e?.message || String(e) };
  }
}

async function run(supabase, userId) {
  // Only rows that are actually on Meta, and only those whose status could still
  // change. A `completed` campaign is finished; re-reading it every list load
  // buys nothing.
  const { data: rows } = await supabase
    .from("campaigns")
    .select("id, status, meta_campaign_id")
    .eq("user_id", userId)
    .not("meta_campaign_id", "is", null)
    .in("status", ["live", "paused", "in_meta_drafts", "planning"]);
  if (!rows?.length) return { updated: 0 };

  const { data: integrations } = await supabase
    .from("user_integrations")
    .select("access_token, ad_account_id")
    .eq("user_id", userId)
    .eq("platform", "meta")
    .eq("is_active", true)
    .not("ad_account_id", "is", null);
  if (!integrations?.length) return { updated: 0 };

  // One request per ad account, archived included — an archived campaign is
  // exactly the case where a row still says "live" and must be corrected.
  const statusByMetaId = new Map();
  for (const int of integrations) {
    const res = await createMetaClient(int.access_token).request(
      `/${normalizeAdAccountId(int.ad_account_id)}/campaigns`,
      {
        params: {
          fields: "id,effective_status",
          effective_status: JSON.stringify(CAMPAIGN_STATUSES_WITH_ARCHIVED),
          limit: "500",
        },
      },
    );
    for (const c of res?.data || []) statusByMetaId.set(String(c.id), c.effective_status);
  }

  let updated = 0;
  for (const row of rows) {
    const meta = statusByMetaId.get(String(row.meta_campaign_id));
    // ⚠️ A campaign Meta no longer returns is left ALONE. "I couldn't see it"
    // and "it is finished" are different facts, and guessing turns a permissions
    // hiccup into a campaign the owner is told is over.
    if (!meta) continue;
    const next = STATUS_MAP[meta];
    if (!next || next === row.status) continue;
    const { error } = await supabase
      .from("campaigns")
      .update({ status: next, updated_at: new Date().toISOString() })
      .eq("id", row.id)
      .eq("user_id", userId);
    if (!error) updated += 1;
  }
  return { updated };
}
