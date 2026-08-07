/**
 * Every creative ever BUILT for a campaign — not just the ones still running.
 *
 * The game is testing creatives, so the record of what has been tried is the
 * asset that compounds. It already exists: every row in generated_ads carries an
 * image, its copy, and the angle it was built to test. What was missing is the
 * read-back. creativeHistoryContext joins on meta_ad_id against the ads Meta
 * currently returns, so the moment an ad is paused, archived or deleted it drops
 * out of Blot's memory — and an ad that was generated but never pushed was never
 * in it at all. On this database that is 34 of 65 creatives invisible.
 *
 * The durable link is generated_ads → creative_experiments.plan_id →
 * campaign_plans.campaign_entity_id. Not campaign_plans.campaign_id, which is
 * populated on almost nothing and yields zero rows.
 *
 * ONE DISTINCTION MATTERS MORE THAN THE REST: an angle that RAN and failed is
 * evidence against it. An angle that was built and never pushed is not evidence
 * of anything, and treating the two the same would quietly retire good ideas
 * nobody ever tested.
 */

const MAX_CREATIVES = 40;

/**
 * @param {Object} supabase — user-scoped client
 * @param {string} userId
 * @param {string} campaignId — the META campaign id (campaign_entity_id on the plan)
 * @returns {Promise<Array<{ad_id, angle, hook, headline, primary_text, image_url, pushed, built_at}>>}
 */
export async function fetchCreativeLedger(supabase, userId, campaignId) {
  if (!campaignId) return [];
  try {
    // Plans for this campaign. Two shapes are in the wild — a single
    // campaign_entity_id and a campaign_entity_ids array — so match either.
    const { data: plans } = await supabase
      .from("campaign_plans")
      .select("id, campaign_entity_id, campaign_entity_ids")
      .eq("user_id", userId);
    const planIds = (plans || [])
      .filter((p) =>
        String(p.campaign_entity_id || "") === String(campaignId)
        || (Array.isArray(p.campaign_entity_ids)
          && p.campaign_entity_ids.map(String).includes(String(campaignId))))
      .map((p) => p.id);
    if (!planIds.length) return [];

    const { data: exps } = await supabase
      .from("creative_experiments")
      .select("id, angle_id, hooks, creative_direction_notes")
      .in("plan_id", planIds);
    if (!exps?.length) return [];
    const expById = Object.fromEntries(exps.map((e) => [e.id, e]));

    const { data: ads } = await supabase
      .from("generated_ads")
      // NOT `angle` — that column lives in a migration that never landed here, and
      // PostgREST fails the whole select on an unknown column. Angle rides in metadata.
      .select("id, meta_ad_id, metadata, experiment_id, image_url, copy_data, created_at")
      .eq("user_id", userId)
      .in("experiment_id", Object.keys(expById))
      .order("created_at", { ascending: true })
      .limit(MAX_CREATIVES);

    return (ads || []).map((a) => {
      const exp = expById[a.experiment_id] || {};
      const meta = a.metadata || {};
      const copy = a.copy_data || {};
      const hooks = Array.isArray(exp.hooks) ? exp.hooks.map((h) => h?.text || h).filter(Boolean) : [];
      return {
        ad_id: a.meta_ad_id || null,
        angle: exp.angle_id || meta.angle || meta.angle_id || null,
        hook: hooks[0] || meta.hook || exp.creative_direction_notes || null,
        headline: first(copy.headline, copy.headlines),
        primary_text: first(copy.primary_text, copy.primary_texts),
        image_url: a.image_url || null,
        // The distinction that decides whether this is evidence.
        pushed: !!a.meta_ad_id,
        built_at: a.created_at || null,
      };
    });
  } catch (err) {
    console.error("[fetchCreativeLedger] Failed:", err.message);
    return [];
  }
}

/** copy_data stores singular strings on some rows and arrays on others. */
function first(single, many) {
  if (typeof single === "string" && single.trim()) return single.trim();
  const arr = Array.isArray(many) ? many : [];
  for (const v of arr) {
    const t = typeof v === "string" ? v : v?.text;
    if (typeof t === "string" && t.trim()) return t.trim();
  }
  return null;
}

/**
 * The block Blot reads before proposing a new angle.
 *
 * `liveById` carries the money for creatives that actually ran, keyed by Meta ad
 * id. Everything else comes from the ledger, so a killed ad keeps its line.
 */
export function formatCreativeLedger(ledger, liveById = {}) {
  if (!ledger?.length) return "";
  const dollars = (c) => (c == null ? null : `$${(c / 100).toFixed(2)}`);

  const lines = ledger.map((c, i) => {
    const bits = [];
    bits.push(c.angle ? `angle: ${c.angle}` : "angle not recorded");
    if (c.hook) bits.push(`hook: "${c.hook}"`);
    if (c.headline) bits.push(`headline: "${c.headline}"`);

    let line = `\n${i + 1}. ${bits.join(", ")}`;
    const live = c.ad_id ? liveById[String(c.ad_id)] : null;
    if (!c.pushed) {
      // Built and never run. NOT evidence against the idea.
      line += "\n   NEVER RAN — built but not pushed. This idea is untested, not disproven.";
    } else if (live && (live.spend_cents || 0) > 0) {
      const conv = live.conversions || 0;
      const cpa = live.cost_per_result_cents || (conv > 0 ? live.spend_cents / conv : null);
      line += `\n   RAN — spent ${dollars(live.spend_cents)}, ${conv} result${conv === 1 ? "" : "s"}`;
      if (cpa) line += ` at ${dollars(cpa)} each`;
      if (live.status) line += ` | ${live.status}`;
    } else if (live) {
      line += "\n   RAN — no spend recorded yet";
    } else {
      // Pushed once, gone from Meta now. The idea was tested; the numbers are
      // out of reach, which is not the same as it never having been tried.
      line += "\n   RAN EARLIER — no longer on the campaign, so its numbers aren't retrievable here.";
    }
    if (c.primary_text) line += `\n   copy: "${truncate(c.primary_text, 160)}"`;
    return line;
  });

  return [
    "\n\n[EVERY CREATIVE BUILT FOR THIS CAMPAIGN]",
    "The full test history, including ads that are paused, deleted, or were never pushed. Read it "
    + "before proposing a new angle.",
    "An angle that RAN with real spend and no results is evidence against it — do not re-pitch it "
    + "unless you are deliberately re-running a winner with a fresh execution, and say so when you "
    + "are. An angle marked NEVER RAN is the opposite: nobody has tested it, so it is still open.",
    "Your job is to find territory this list has not covered yet.",
    ...lines,
  ].join("");
}

function truncate(s, n) {
  const t = String(s || "").replace(/\s+/g, " ").trim();
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
}
