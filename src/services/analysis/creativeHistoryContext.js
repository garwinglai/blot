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
 * The angle/hook genome comes from generated_ads (+ creative_experiments): plan-built
 * ads link through experiment_id, chat refreshes carry it on the row itself
 * (metadata.source === "creative_refresh", written at push by campaign-actions).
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

const MAX_ADS = 25;
const MIN_SPEND_FOR_VERDICT_CENTS = 2000; // below ~$20 a CPA read is noise, not a verdict

const dollars = (c) => (c == null ? "—" : `$${(c / 100).toFixed(2)}`);

/** One ad's line: what it tested, what it cost, what it returned. */
function fmtAdLine(ad, genome) {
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

    const genRes = await supabase
      .from("generated_ads")
      // NOT `angle` — the column is in a migration that never landed on this database,
      // and PostgREST fails the whole select on an unknown column. Angle rides in metadata.
      .select("meta_ad_id, metadata, experiment_id, image_url")
      .eq("user_id", userId)
      .in("meta_ad_id", adIds);

    const gen = genRes?.data || [];

    // Plan-built ads keep their angle on creative_experiments; refreshes keep it on the row.
    const expIds = [...new Set(gen.map((g) => g.experiment_id).filter(Boolean))];
    let expById = {};
    if (expIds.length) {
      const { data: exps } = await supabase
        .from("creative_experiments")
        .select("id, angle_id, hooks, creative_direction_notes")
        .in("id", expIds);
      expById = Object.fromEntries((exps || []).map((e) => [e.id, e]));
    }

    const genomeByAd = {};
    for (const g of gen) {
      if (!g.meta_ad_id) continue;
      const exp = g.experiment_id ? expById[g.experiment_id] : null;
      const hooks = Array.isArray(exp?.hooks) ? exp.hooks.map((h) => h?.text || h).filter(Boolean) : [];
      const meta = g.metadata || {};
      genomeByAd[String(g.meta_ad_id)] = {
        // `angle_id` is what the plan-build bridge stamps (source: "cohort_bridge");
        // `angle` is what a chat refresh writes. Read both, prefer the experiment row.
        angle: exp?.angle_id || meta.angle || meta.angle_id || null,
        hook: hooks[0] || meta.hook || exp?.creative_direction_notes || null,
        added_as_refresh: meta.source === "creative_refresh",
      };
    }

    let s = "\n\n[CREATIVE ALREADY TESTED ON THIS CAMPAIGN]";
    s += "\nEvery ad that has run here, what idea it was testing, and what that idea cost. Use this before proposing a refresh: do NOT pitch an angle that already ran unless you are deliberately re-running a winner with a fresh execution, and say so when you are. An angle with real spend and no results is evidence against it, not an untested idea.";
    for (const ad of ads) {
      s += fmtAdLine(ad, genomeByAd[String(ad.id)]);
    }

    const untracked = ads.filter((a) => !genomeByAd[String(a.id)]).length;
    if (untracked) {
      s += `\nNote: ${untracked} of these ads predate angle tracking, so their angle isn't recorded. Read the ad copy above (and look at the creative with view_running_creative) before assuming what they tested.`;
    }
    return s;
  } catch (err) {
    console.error("[buildCreativeHistoryContext] Failed:", err.message);
    return "";
  }
}
