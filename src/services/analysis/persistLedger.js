/**
 * Persist the daily metric rows an analysis just fetched into the ledger
 * (campaign_metrics_daily) — so the learning substrate fills from EVERY
 * analysis (on-demand OR cron), not only the cron's account-wide sync.
 *
 * This is the fix for the ledger being handcuffed to the cron: the on-demand
 * analyzer already pulls per-day insights but summarized them into a trend and
 * threw the detail away. Here we transform the raw rows with the SAME shared
 * transform the cron uses (transformCoreRow), so on-demand rows are byte-identical
 * to cron rows, and upsert them idempotently.
 *
 * GRAIN: campaign, ad set, AND ad. It was campaign-only, and that single gap broke
 * the action → outcome loop: measureActionOutcomes judges a move against its OWN
 * entity's daily rows, and almost every move Blot recommends targets an ad or an ad
 * set (pause this ad, edit that ad set's placements, add a creative to it). With no
 * rows at those grains there was nothing to compare, so every such move measured
 * "inconclusive" — Blot could log what it did and never learn whether it worked.
 * Blot decides at every grain, so it has to remember at every grain.
 */

import { transformCoreRow, dedupeRowsByKey, ledgerRowKey } from "./transformMetrics";
import { upsertCoreMetrics } from "./upsertRows";
import { logEvent } from "@/lib/utils/eventLog";

/**
 * Map raw per-day insights → campaign_metrics_daily rows, at every grain the fetch
 * returned. Pure — no I/O, so it's directly testable. Filters rows with no date (can't
 * be a dated fact) or no resolvable entity, and backfills campaign_id / entity_id from
 * the queried campaign id when Meta's per-campaign daily row omits them.
 *
 * DEDUPED on the table's own unique key (user_id, date, entity_type, entity_id). A
 * repeated key inside ONE upsert makes Postgres reject the whole batch ("cannot affect
 * row a second time") and upsertCoreMetrics only logs the error, so a single duplicate
 * would silently drop every row in the run. Last write wins.
 *
 * @param {object} args
 * @param {object[]} [args.dailyRaw]      - campaign-level daily insight rows
 * @param {object[]} [args.adSetDailyRaw] - ad-set-level daily insight rows
 * @param {object[]} [args.adDailyRaw]    - ad-level daily insight rows
 * @param {string} args.userId
 * @param {string} [args.metaCampaignId]
 * @returns {object[]} campaign_metrics_daily-ready rows
 */
export function buildLedgerRows({ dailyRaw, adSetDailyRaw, adDailyRaw, userId, metaCampaignId = null }) {
  const rows = [];

  const add = (insights, entityType) => {
    for (const insight of Array.isArray(insights) ? insights : []) {
      const row = transformCoreRow(insight, userId, entityType);
      row.campaign_id = row.campaign_id || metaCampaignId || null;
      // Only the campaign grain can fall back to the queried id — an ad or ad-set row
      // with no id of its own is unidentifiable, and defaulting it to the campaign id
      // would file it under the wrong entity and corrupt every later read of it.
      if (entityType === "campaign") row.entity_id = row.entity_id || metaCampaignId;
      rows.push(row);
    }
  };

  add(dailyRaw, "campaign");
  add(adSetDailyRaw, "adset");
  add(adDailyRaw, "ad");

  // dedupeRowsByKey drops undated / unidentifiable rows and collapses repeats —
  // the same guard the cron sync applies, so both writers are protected alike.
  return dedupeRowsByKey(rows, ledgerRowKey).rows;
}

/**
 * Persist the fetched daily rows to campaign_metrics_daily. Idempotent (upsert on
 * user_id,date,entity_type,entity_id). Returns the row count written. Never throws,
 * so a persist failure can't break the analysis it rides on, but a rejected write is
 * logged to event_logs: since the nightly sync was removed (0137678e) this is the
 * ledger's ONLY writer, and a failure nobody can see is a ledger that silently stops.
 *
 * @param {{ adminClient: object, userId: string, metaCampaignId?: string, fresh: object }} args
 * @returns {Promise<number>}
 */
export async function persistCampaignLedger({ adminClient, userId, metaCampaignId = null, fresh }) {
  if (!adminClient || !userId || !fresh) return 0;
  const rows = buildLedgerRows({
    dailyRaw: fresh.dailyRaw,
    adSetDailyRaw: fresh.adSetDailyRaw,
    adDailyRaw: fresh.adDailyRaw,
    userId,
    metaCampaignId,
  });
  if (!rows.length) return 0;
  const res = await upsertCoreMetrics(adminClient, rows);
  if (res?.error) {
    await logEvent({
      level: "error", source: "analysis", eventType: "ledger.write_failed", userId,
      message: `Daily metrics not saved for campaign ${metaCampaignId}: ${res.error}`,
      context: { meta_campaign_id: metaCampaignId, rows: rows.length, error: res.error },
    });
    return 0;
  }
  return rows.length;
}
