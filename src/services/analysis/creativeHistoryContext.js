/**
 * What creative has already been tested on this campaign — the block that lets a
 * mid-flight refresh start from knowledge instead of a blank page.
 *
 * The pinned chat already carried each LIVE ad's copy and numbers. What it never
 * carried was the STRATEGY behind them: which angle each ad was built to test, the
 * hook it led with, and whether that idea earned its spend. Without that, Blot's
 * "let's test a new angle" was a guess that could re-propose an angle the owner
 * already burned $400 proving wrong.
 *
 * The angle/hook genome comes from loadLaunchedAds: meta_ads names the draft creative
 * each Meta ad came from, and the creative holds the angle and hook.
 *
 * The MONEY comes from the caller's live Meta insights, deliberately NOT from
 * campaign_metrics_daily — verified live, that ledger holds campaign-grain rows only
 * (zero ad rows, ever), so joining it would have printed "no spend recorded yet" under
 * every angle while the real numbers sat in the ad list right above.
 *
 * Ads with no genome row (imported, or built before this existed) are still listed
 * as tested with an "angle not recorded" note — silently dropping them would read as
 * "never tried", the one wrong answer.
 */

import { loadLaunchedAds } from "@/services/metaAds/loadLaunchedAds";
import { loadEditSplits, beforeEdit } from "@/services/metaAds/editSplits";

const MAX_ADS = 25;
const MIN_SPEND_FOR_VERDICT_CENTS = 2000; // below ~$20 a CPA read is noise, not a verdict

const dollars = (c) => (c == null ? "—" : `$${(c / 100).toFixed(2)}`);

/** One ad's line: what it tested, what it cost, what it returned — split at an edit. */
function fmtAdLine(ad, genome, split = null) {
  const bits = [];
  if (genome?.angle) bits.push(`angle: ${genome.angle}`);
  if (genome?.hook) bits.push(`hook: "${genome.hook}"`);
  if (!genome?.angle && !genome?.hook) bits.push("angle not recorded");
  if (genome?.added_as_refresh) bits.push("added mid-flight as a refresh");

  let line = `\n- ${ad.name}${ad.id ? ` [ad ${ad.id}]` : ""} — ${bits.join(", ")}`;
  if (ad.status) line += ` | ${ad.status}`;

  const spend = ad.spend_cents || 0;
  if (spend) {
    const conversions = ad.conversions || 0;
    const cpa = ad.cost_per_result_cents || (conversions > 0 ? spend / conversions : null);
    line += ` | spent ${dollars(spend)}, ${conversions} result${conversions === 1 ? "" : "s"}`;
    if (cpa) line += ` at ${dollars(cpa)} each`;
    if (spend < MIN_SPEND_FOR_VERDICT_CENTS) line += " (too little spend to judge the idea)";
  } else {
    line += " | no spend yet";
  }
  // Meta's totals above mix the words before and after an edit; say which earned what.
  if (split) {
    const before = beforeEdit({ spend_cents: spend, conversions: ad.conversions || 0 }, split);
    const when = new Date(split.edited_at).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
    const was = split.previous?.headline || split.previous?.hook;
    line += ` | edited ${when}: ${dollars(split.since.spend_cents)}, ${split.since.conversions} result${split.since.conversions === 1 ? "" : "s"} since with these words`;
    line += `, ${dollars(before.spend_cents)}, ${before.conversions} before${was ? ` when it said "${was}"` : ""}`;
  }
  return line;
}

/**
 * @param {Object} supabase — user-scoped client
 * @param {string} userId
 * @param {Array<{id, name, status, spend_cents, conversions, cost_per_result_cents}>} liveAds
 *   Ads currently on the campaign, with the caller's live insights already attached.
 * @returns {Promise<string>} context block, or "" when there's nothing to say
 */
export async function buildCreativeHistoryContext(supabase, userId, liveAds = []) {
  try {
    const ads = (liveAds || []).filter((a) => a?.id).slice(0, MAX_ADS);
    if (!ads.length) return "";
    const adIds = ads.map((a) => String(a.id));

    // What each live ad was testing, from the one reader of launched ads, and for an ad edited
    // since launch, what its current words earned since the edit.
    const launched = await loadLaunchedAds(supabase, userId, { metaAdIds: adIds });
    const splits = await loadEditSplits(supabase, userId, launched);
    const genomeByAd = {};
    for (const row of launched) {
      genomeByAd[String(row.meta_ad_id)] = {
        angle: row.creative?.angle || row.strategy?.angle_label || null,
        hook: row.creative?.hook || null,
        added_as_refresh: row.source === "chat_add",
      };
    }

    let s = "\n\n[CREATIVE ALREADY TESTED ON THIS CAMPAIGN]";
    s += "\nEvery ad that has run here, what idea it was testing, and what that idea cost. Use this before proposing a refresh: do NOT pitch an angle that already ran unless you are deliberately re-running a winner with a fresh execution, and say so when you are. An angle with real spend and no results is evidence against it, not an untested idea.";
    for (const ad of ads) {
      s += fmtAdLine(ad, genomeByAd[String(ad.id)], splits.get(String(ad.id)));
    }

    const untracked = ads.filter((a) => !genomeByAd[String(a.id)]).length;
    if (untracked) {
      s += `\nNote: ${untracked} of these ads predate angle tracking, so their angle isn't recorded. Read the ad copy above (and look at the creative with read_campaign with action look_at_ads) before assuming what they tested.`;
    }
    return s;
  } catch (err) {
    console.error("[buildCreativeHistoryContext] Failed:", err.message);
    return "";
  }
}
