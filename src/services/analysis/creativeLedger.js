/**
 * Every creative ever BUILT for a campaign — not just the ones still running.
 *
 * The game is testing creatives, so the record of what has been tried is the
 * asset that compounds. It already exists. What was missing is the read-back:
 * creativeHistoryContext joins on meta_ad_id against the ads Meta currently
 * returns, so the moment an ad is paused, archived or deleted it drops out of
 * Blot's memory — and one that was generated but never pushed was never in it.
 *
 * TWO SOURCES, because the product has two eras and both are live:
 *   - creative_cohort_drafts — every plan built since the v5 rebuild. This is
 *     where a modern campaign's creatives actually are, and reading only the
 *     older table returned an EMPTY ledger for every campaign built today.
 *   - generated_ads via creative_experiments — legacy plans, plus chat refreshes
 *     pushed through propose_creative, which still write there.
 *
 * The durable campaign link is campaign_plans.campaign_entity_id, which holds the
 * INTERNAL campaigns.id (a uuid), not a Meta id. Not campaign_plans.campaign_id,
 * which is populated on 2 of 95 plans and returns nothing.
 *
 * ONE DISTINCTION MATTERS MORE THAN THE REST: an angle that RAN and failed is
 * evidence against it. An angle that was built and never pushed is not evidence
 * of anything, and treating the two the same would quietly retire good ideas
 * nobody ever tested.
 */

import { dogfoodLog } from "@/lib/utils/dogfoodLog";

const MAX_CREATIVES = 40;

/**
 * @param {Object} supabase — user-scoped client
 * @param {string} userId
 * @param {string} campaignId — the internal campaigns.id OR the Meta campaign id;
 *        resolved to the internal one, which is what campaign_entity_id holds
 * @returns {Promise<Array<{ad_id, angle, hook, headline, primary_text, image_url, pushed, built_at}>>}
 */
export async function fetchCreativeLedger(supabase, userId, campaignId) {
  if (!campaignId) return [];
  try {
    // Callers hand this either the internal campaigns.id or the Meta campaign id,
    // depending on which surface opened the campaign. campaign_entity_id only ever
    // holds the internal one, so resolve first — matching the raw argument would
    // silently return nothing for every campaign opened by its Meta id.
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(campaignId);
    let entityId = isUuid ? campaignId : null;
    if (!entityId) {
      const { data: row } = await supabase
        .from("campaigns")
        .select("id")
        .eq("user_id", userId)
        .eq("meta_campaign_id", String(campaignId))
        .maybeSingle();
      entityId = row?.id || null;
    }
    if (!entityId) {
      dogfoodLog(`[creativeLedger] no campaigns row for ${campaignId} — no history`);
      return [];
    }
    // Plans for this campaign. Two shapes are in the wild — a single
    // campaign_entity_id and a campaign_entity_ids array — so match either.
    const { data: plans } = await supabase
      .from("campaign_plans")
      .select("id, campaign_entity_id, campaign_entity_ids")
      .eq("user_id", userId);
    const planIds = (plans || [])
      .filter((p) =>
        String(p.campaign_entity_id || "") === String(entityId)
        || (Array.isArray(p.campaign_entity_ids)
          && p.campaign_entity_ids.map(String).includes(String(entityId))))
      .map((p) => p.id);
    if (!planIds.length) {
      // An empty ledger and a campaign with genuinely no history are the same
      // silence downstream, and Blot reads that silence as "nothing tested". Say
      // which one this is, or diagnosing it is guesswork.
      dogfoodLog(`[creativeLedger] campaign ${entityId}: 0 plans of ${(plans || []).length} for this user`);
      return [];
    }

    // MODERN PLANS LIVE HERE. Everything built since the v5 rebuild is a box in
    // creative_cohort_drafts, and creative_experiments is not written at all — so
    // reading only the experiments chain returned an empty ledger for every
    // campaign built today, and a full one only for legacy plans. Verified on the
    // dogfood database: every recent plan has one cohort draft and zero
    // experiments.
    const { data: drafts } = await supabase
      .from("creative_cohort_drafts")
      .select("creatives, updated_at")
      .eq("user_id", userId)
      .in("plan_id", planIds);
    const fromDrafts = (drafts || []).flatMap((d) =>
      (Array.isArray(d.creatives) ? d.creatives : []).map((c) => ({
        ad_id: null,
        angle: c?.angle?.label || null,
        hook: c?.angle?.hook || null,
        headline: firstCopy(c?.copy?.headlines),
        primary_text: firstCopy(c?.copy?.primary_texts),
        image_url: null,
        // A box only counts as BUILT once something is bound to it. A seeded box
        // with an angle and no picture is a slot, not a creative, and listing it
        // as tested would be the same lie the old block told in reverse.
        pushed: false,
        built_at: d.updated_at || null,
        _built: !!(c?.asset_id || (c?.cards || []).length),
      })),
    ).filter((c) => c._built);

    const { data: exps } = await supabase
      .from("creative_experiments")
      .select("id, angle_id, hooks, creative_direction_notes")
      .in("plan_id", planIds);
    // Legacy plans (and chat refreshes pushed via propose_creative) still land in
    // generated_ads. Both sources are live, so read both rather than picking one.
    if (!exps?.length) {
      dogfoodLog(`[creativeLedger] campaign ${entityId}: ${fromDrafts.length} creatives from cohort drafts, no legacy experiments`);
      return fromDrafts.slice(0, MAX_CREATIVES);
    }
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

    const fromAds = (ads || []).map((a) => {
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

    // Ads that reached Meta first — they carry the money, and an idea with real
    // spend behind it is the more useful thing to read at the top of the list.
    const out = [...fromAds, ...fromDrafts].slice(0, MAX_CREATIVES);
    const pushed = out.filter((c) => c.pushed).length;
    dogfoodLog(`[creativeLedger] campaign ${entityId}: ${out.length} creatives (${fromAds.length} legacy, ${fromDrafts.length} from drafts, ${pushed} reached Meta) across ${planIds.length} plan(s)`);
    return out;
  } catch (err) {
    console.error("[fetchCreativeLedger] Failed:", err.message);
    return [];
  }
}

/** Cohort copy rows are [{ text }] arrays. */
function firstCopy(arr) {
  for (const v of Array.isArray(arr) ? arr : []) {
    if (typeof v?.text === "string" && v.text.trim()) return v.text.trim();
  }
  return null;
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

  // GROUPED BY ANGLE, because the count is the finding. A flat list says an angle
  // was tried; it cannot say whether it was tried once or three times, and that is
  // the difference between "this angle is dead" and "this angle needs a better
  // shot". Getting that wrong retires a good idea over one bad execution.
  // Keyed on a NORMALIZED angle, because the same angle is stored two ways: a
  // snake_case angle_id on legacy experiments ("won_t_leak_on_your_floors") and a
  // human label on cohort boxes ("Won't leak on your floors"). Grouping on the raw
  // string split every angle in two, which reads as twice as many angles each half
  // as tested — the precise wrong conclusion this block exists to prevent.
  const groups = new Map();
  for (const c of ledger) {
    const key = angleKey(c.angle);
    if (!groups.has(key)) groups.set(key, { label: null, items: [] });
    const g = groups.get(key);
    g.items.push(c);
    // Prefer the human label over the id when both forms are present.
    if (c.angle && (!g.label || looksLikeId(g.label))) g.label = c.angle;
  }

  const blocks = [...groups.values()].map(({ label, items }) => {
    const angle = label || "(angle not recorded)";
    const live = items.map((c) => (c.ad_id ? liveById[String(c.ad_id)] : null));
    const ranCount = items.filter((c, i) => c.pushed && live[i]).length;
    const spend = live.reduce((t, l) => t + (l?.spend_cents || 0), 0);
    const conv = live.reduce((t, l) => t + (l?.conversions || 0), 0);

    let head = `\n\nANGLE: ${angle} — ${items.length} execution${items.length === 1 ? "" : "s"}`;
    if (ranCount === 0) {
      head += ", none ever ran. This angle is UNTESTED, not disproven.";
    } else {
      head += `, ${ranCount} ran`;
      if (spend > 0) {
        head += ` | ${dollars(spend)} spent, ${conv} result${conv === 1 ? "" : "s"}`;
        if (conv > 0) head += ` at ${dollars(spend / conv)} each`;
        // The distinction the grouping exists for. Counts the executions that
        // actually RAN — the ones that never launched prove nothing either way,
        // and including them would overstate how thoroughly this was tested.
        head += ranCount > 1
          ? ` across ${ranCount} different executions — if those all failed, the ANGLE is the problem, not the shot.`
          : " on a SINGLE execution — a weak result here may be the shot, not the angle. Try another execution before retiring it.";
      } else {
        head += " | no spend recorded yet";
      }
    }

    const rows = items.map((c, i) => {
      const l = live[i];
      const label = c.headline || c.hook || "(no copy recorded)";
      let r = `\n  - "${truncate(label, 90)}"`;
      if (c.ad_id) r += ` [ad ${c.ad_id}]`;
      if (!c.pushed) r += " — never ran";
      else if (l && (l.spend_cents || 0) > 0) {
        const cpa = l.cost_per_result_cents || (l.conversions > 0 ? l.spend_cents / l.conversions : null);
        r += ` — ${dollars(l.spend_cents)}, ${l.conversions || 0} result${l.conversions === 1 ? "" : "s"}`;
        if (cpa) r += ` at ${dollars(cpa)} each`;
      } else if (l) r += " — no spend yet";
      else r += " — ran earlier, numbers no longer retrievable";
      if (c.primary_text) r += `\n    copy: "${truncate(c.primary_text, 140)}"`;
      return r;
    });

    return head + rows.join("");
  });

  return [
    "\n\n[EVERY CREATIVE BUILT FOR THIS CAMPAIGN]",
    "The full test history, grouped by the angle each creative was built to test, including ads "
    + "that are paused, deleted, or were never pushed. Read it before proposing anything new.",
    "COUNT THE EXECUTIONS, not just the angles. An angle that failed across several different "
    + "executions is dead — stop running it. An angle that failed on ONE execution may only have "
    + "had a weak shot, and retiring it is how a good idea gets thrown away. An angle marked "
    + "UNTESTED has never run at all, so it is still open.",
    "Your job is to find territory this list has not covered yet, or to name the angle that "
    + "deserves a better execution.",
    "These are creatives, not ad ids. Only an explicit [ad <id>] is one — never pass anything else "
    + "from this list to a tool that expects an ad id.",
  ].join("\n") + blocks.join("");
}

/** Same angle, whichever way it was stored. */
function angleKey(angle) {
  return String(angle || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "")
    .trim() || "_unrecorded";
}

/** A stored angle_id, not something to show a user. */
function looksLikeId(s) {
  return /^[a-z0-9_]+$/.test(String(s || ""));
}

function truncate(s, n) {
  const t = String(s || "").replace(/\s+/g, " ").trim();
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
}
