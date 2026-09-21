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
 * The NAME rides along on the same read. A campaign renamed in Ads Manager used to
 * keep Blot's old name forever, because nothing ever read one back. That is safe only
 * because a rename in Blot is pushed to Meta first (see PATCH /api/campaigns/[id]) —
 * without that, this would silently undo every rename the owner made here.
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

/**
 * The statuses worth re-reading. A `completed` or `archived` campaign is finished, so
 * re-reading it every list load buys nothing.
 *
 * ⚠️ EXPORTED BECAUSE THE RENAME ROUTE NEEDS THE SAME LIST. A campaign in one of these
 * states has its name overwritten from Meta here, so a rename must reach Meta first;
 * one outside them is never read back, so a local rename is safe.
 */
export const META_SYNCED_STATUSES = ["live", "paused", "in_meta_drafts", "planning"];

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
      new Promise((resolve) => setTimeout(() => resolve({ updated: 0, changes: [], timedOut: true }), TIMEOUT_MS)),
    ]);
  } catch (e) {
    console.warn("[refreshMetaStatuses] skipped:", e?.message);
    return { updated: 0, changes: [], error: e?.message || String(e) };
  }
}

async function run(supabase, userId) {
  // Only rows that are actually on Meta, and only those whose status could still
  // change. A `completed` campaign is finished; re-reading it every list load
  // buys nothing.
  const { data: rows } = await supabase
    .from("campaigns")
    .select("id, name, status, meta_campaign_id")
    .eq("user_id", userId)
    .not("meta_campaign_id", "is", null)
    .in("status", META_SYNCED_STATUSES);
  if (!rows?.length) return { updated: 0, changes: [] };

  const { data: integrations } = await supabase
    .from("user_integrations")
    .select("access_token, ad_account_id")
    .eq("user_id", userId)
    .eq("platform", "meta")
    .eq("is_active", true)
    .not("ad_account_id", "is", null);
  if (!integrations?.length) return { updated: 0, changes: [] };

  // One request per ad account, archived included — an archived campaign is
  // exactly the case where a row still says "live" and must be corrected.
  const liveByMetaId = new Map();
  for (const int of integrations) {
    const res = await createMetaClient(int.access_token).request(
      `/${normalizeAdAccountId(int.ad_account_id)}/campaigns`,
      {
        params: {
          fields: "id,name,effective_status",
          effective_status: JSON.stringify(CAMPAIGN_STATUSES_WITH_ARCHIVED),
          limit: "500",
        },
      },
    );
    for (const c of res?.data || []) {
      liveByMetaId.set(String(c.id), { status: c.effective_status, name: c.name || null });
    }
  }

  let updated = 0;
  const changes = [];
  for (const row of rows) {
    const meta = liveByMetaId.get(String(row.meta_campaign_id));
    // ⚠️ A campaign Meta no longer returns is left ALONE. "I couldn't see it"
    // and "it is finished" are different facts, and guessing turns a permissions
    // hiccup into a campaign the owner is told is over.
    if (!meta) continue;

    const patch = {};
    const next = STATUS_MAP[meta.status];
    if (next && next !== row.status) patch.status = next;
    // Meta is the authority on the name because every rename here is pushed there
    // before it is stored here. An empty name from Meta is a missing field, not a
    // cleared one, so it is ignored rather than written over a real name.
    if (meta.name && meta.name !== row.name) patch.name = meta.name;
    if (Object.keys(patch).length === 0) continue;

    patch.updated_at = new Date().toISOString();
    const { error } = await supabase
      .from("campaigns")
      .update(patch)
      .eq("id", row.id)
      .eq("user_id", userId);
    if (error) continue;

    updated += 1;
    // ⚠️ STATUS AND RENAME ARE REPORTED SEPARATELY, and the caller must keep them
    // apart. Both belong in the change history, but only a status move may switch an
    // agent off — a campaign that was merely renamed must not cost anyone their
    // morning report.
    changes.push({
      id: row.id,
      metaCampaignId: row.meta_campaign_id,
      name: patch.name || row.name || null,
      status: patch.status ? { from: row.status, to: patch.status } : null,
      rename: patch.name ? { from: row.name || null, to: patch.name } : null,
    });
  }
  // ⚠️ REPORTED, NOT ACTED ON. This is the only thing in Blot that notices a change
  // made in Ads Manager, so it is tempting to hang consequences off it — but it runs
  // inside a 2.5s race on a hot list read, and work started here can be abandoned
  // mid-way. Callers decide what a change means; see /api/campaigns.
  return { updated, changes };
}
