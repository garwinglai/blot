/**
 * Persist the daily metric rows an analysis just fetched into the ledger
 * (campaign_metrics_daily) — so the learning substrate fills from EVERY
 * analysis (on-demand OR cron), not only the cron's account-wide sync.
 *
 * This is the fix for the ledger being handcuffed to the cron: the on-demand
 * analyzer already pulls per-day campaign insights (fetchFreshData.dailyRaw) but
 * summarized them into a trend and threw the detail away. Here we transform the
 * raw rows with the SAME shared transform the cron uses (transformCoreRow), so
 * on-demand rows are byte-identical to cron rows, and upsert them idempotently.
 *
 * Grain: campaign-level daily only. Per-ad daily (the genome grain) is a later
 * phase and needs an explicit per-ad daily fetch — not what the on-demand path
 * fetches today.
 */

import { transformCoreRow } from "./transformMetrics";
import { upsertCoreMetrics } from "./upsertRows";

/**
 * Map raw per-day campaign insights → campaign_metrics_daily rows. Pure — no I/O,
 * so it's directly testable. Filters rows with no date (can't be a dated fact),
 * and backfills campaign_id / entity_id from the queried campaign id when Meta's
 * per-campaign daily row omits them.
 *
 * @param {{ dailyRaw?: object[], userId: string, metaCampaignId?: string }} args
 * @returns {object[]} campaign_metrics_daily-ready rows
 */
export function buildLedgerRows({ dailyRaw, userId, metaCampaignId = null }) {
  const rows = [];
  const daily = Array.isArray(dailyRaw) ? dailyRaw : [];
  for (const insight of daily) {
    const row = transformCoreRow(insight, userId, "campaign");
    if (!row.date) continue; // a ledger fact must be dated
    row.campaign_id = row.campaign_id || metaCampaignId || null;
    row.entity_id = row.entity_id || metaCampaignId;
    if (!row.entity_id) continue;
    rows.push(row);
  }
  return rows;
}

/**
 * Persist the fetched daily rows to campaign_metrics_daily. Idempotent (upsert on
 * user_id,date,entity_type,entity_id). Returns the row count written. Never throws
 * on empty input; upsertCoreMetrics swallows DB errors so a persist failure can't
 * break the analysis it rides on.
 *
 * @param {{ adminClient: object, userId: string, metaCampaignId?: string, fresh: object }} args
 * @returns {Promise<number>}
 */
export async function persistCampaignLedger({ adminClient, userId, metaCampaignId = null, fresh }) {
  if (!adminClient || !userId || !fresh) return 0;
  const rows = buildLedgerRows({ dailyRaw: fresh.dailyRaw, userId, metaCampaignId });
  if (!rows.length) return 0;
  await upsertCoreMetrics(adminClient, rows);
  return rows.length;
}
