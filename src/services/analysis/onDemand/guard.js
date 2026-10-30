/**
 * Analyzer — step 3: guard. Turns the model's moves into cards that can actually run.
 *
 * It resolves each target ref to a real Meta id and drops only a move that cannot be carried out
 * as written: an action that does not exist, a target that is not there, a creative with no ad
 * set to land in, a pause aimed at the wrong level, an edit with nothing in it, a duplicate, half
 * of a linked move.
 *
 * ⚠️ IT DOES NOT JUDGE. Owner's call 2026-10-29: Blot decides and the owner approves every card,
 * so the five checks that used to delete a move on judgment (few results, few views, still
 * learning, profit unconfirmed, campaign not running) now reach the owner as cautions on the card
 * (guardCautions). The model sees the same facts on its sheet.
 *
 * Every drop is recorded with its rule (the second return value), and the analysis saves them
 * with the run, so how often each rule fires, and what it removed, can be read back.
 */

import { changeSpec } from "./changeSpec";
import { cautionsFor } from "./guardCautions";
import { mapActionSeverity } from "@/services/analysis/lifecycleUpsert";
import {
  RECOMMENDABLE_ACTION_KEYS as VALID_ACTIONS,
  ENTITY_REQUIRED_ACTION_KEYS as ENTITY_REQUIRED_ACTIONS,
  anchorsToAdSet,
} from "@/lib/ads/actions/registry";

// The action vocabulary comes from the registry (single source, see ACTION_REGISTRY).
//   VALID_ACTIONS          = recommendable levers; anything else is dropped before the DB
//   ENTITY_REQUIRED_ACTIONS = must resolve a specific ad/ad-set target (kill_ad, kill_adset)
// Edits made to a live ad set in place, through edit_ad_set.
const AD_SET_EDITS = new Set(["placement_edit", "audience_edit", "geo_edit"]);

const URGENCY_SEVERITY = { now: "warning", soon: "watch", monitor: "info" };

/**
 * @param {Array} recs - reason() recommendations [{ action_type, target_ref, why, confidence, urgency }]
 * @param {object} facts - gatherFacts() output
 * @param {string} metaCampaignId
 * @returns {{ actions: Array, drops: Array }} persistence-shaped actions for upsertLifecycleResults,
 *   and every move that could not run, each with its `rule`
 */
export function guardRecommendations(recs = [], facts, metaCampaignId) {
  const adsets = facts.ad_sets || [];
  const ads = facts.ads || [];
  // A campaign that isn't delivering has no fire to put out today — cap "now" to
  // "soon" so a dormant/ended report never shows an URGENT badge on a relaunch move.
  const notDelivering = facts.campaign_state === "dormant" || facts.campaign_state === "ended";
  const seen = new Set();
  const out = [];
  const drops = [];
  const named = (text) => nameRefs(text, adsets, ads);
  const drop = (r, rule, detail = null) => {
    drops.push({ rule, action_type: r.action_type || null, target_ref: r.target_ref || null, title: named(r.title) || null, why: named(r.why) || null, ...(detail ? { detail } : {}) });
  };

  for (const r of recs) {
    if (!VALID_ACTIONS.has(r.action_type)) { drop(r, "unknown_action"); continue; }

    let entityType = "campaign";
    let entityId = metaCampaignId;
    let targetEntity = null;

    if (r.target_ref) {
      const [kind, idxStr] = String(r.target_ref).split(":");
      const idx = Number.parseInt(idxStr, 10);
      const pool = kind === "adset" ? adsets : kind === "ad" ? ads : null;
      targetEntity = pool && Number.isInteger(idx) ? pool[idx] : null;
      if (kind === "adset" || kind === "ad") {
        if (!targetEntity?.id) { drop(r, "unknown_target"); continue; }
        entityType = kind === "adset" ? "adset" : "ad";
        entityId = targetEntity.id;
      }
    }

    // Creative-add levers (anchorsToAdSet) land a NEW ad in an existing AD SET, or start a new
    // ad set copying one (test_new_angle, where the resolved ad set is the one it copies). The model refs the fatiguing or winning AD, but the move targets that ad's PARENT
    // ad set — consolidation: the fresh creative joins the existing ad set so Meta rotates
    // between them. Resolve the card's entity to that landing ad set so the propose_creative flow
    // gets it directly.
    //
    // ⚠️ NO CAMPAIGN-LEVEL CREATIVE CARD. One used to survive here with a flag that sent the owner
    // into chat to pick the ad set, which is Blot's call to make. placeCreative asks Blot for the
    // ad set before this runs, so a move still unplaced here means that ask failed. A single ad
    // set is not a choice, so it lands there.
    if (anchorsToAdSet(r.action_type) && entityType !== "adset") {
      let landing = entityType === "ad"
        ? adsets.find((as) => as.ref === targetEntity?.adset_ref)
        : null;
      if (!landing && adsets.length === 1) landing = adsets[0];
      if (!landing?.id) {
        console.warn(`[guard] dropped ${r.action_type} "${r.title || ""}": no ad set named for the new ad (${adsets.length} ad sets).`);
        drop(r, "no_ad_set", `${adsets.length} ad sets`);
        continue;
      }
      entityType = "adset";
      entityId = landing.id;
      targetEntity = landing;
    }

    // Action / entity coherence.
    if ((r.action_type === "kill_ad" && entityType !== "ad")
      || (r.action_type === "kill_adset" && entityType !== "adset")
      || (ENTITY_REQUIRED_ACTIONS.has(r.action_type) && !targetEntity)) {
      drop(r, "wrong_target", `on a ${entityType}`);
      continue;
    }

    // An ad-set edit lands on an ad set, and an audience or location card with no change in it
    // would send chat to re-decide the move, which is the analysis's call.
    if (AD_SET_EDITS.has(r.action_type)) {
      const spec = changeSpec(r);
      const empty = r.action_type === "audience_edit"
        ? !["age_min", "age_max", "genders", "advantage_audience"].some((k) => spec[k] != null)
        : r.action_type === "geo_edit" ? !spec.countries && !spec.us_states : false;
      if (entityType !== "adset" || empty) {
        const why = entityType !== "adset" ? `on a ${entityType}, not an ad set` : "no change it could carry out";
        console.warn(`[guard] dropped ${r.action_type} "${r.title || ""}": ${why}.`);
        drop(r, entityType !== "adset" ? "wrong_target" : "empty_edit", why);
        continue;
      }
    }

    // Turning an ad back on only does something to an ad paused at its own level, in an ad set
    // that is running. Meta reports a running ad inside a paused ad set as ADSET_PAUSED, and
    // switching that ad on would show the owner "Done" while nothing delivers.
    if (r.action_type === "creative_rotation") {
      const parent = adsets.find((as) => as.ref === targetEntity?.adset_ref);
      if (entityType !== "ad" || targetEntity?.effectiveStatus !== "PAUSED" || parent?.effectiveStatus !== "ACTIVE") {
        const why = `ad is ${targetEntity?.effectiveStatus || "unknown"}, its ad set ${parent?.effectiveStatus || "unknown"}`;
        console.warn(`[guard] dropped creative_rotation "${r.title || ""}": ${why}.`);
        drop(r, "nothing_to_turn_on", why);
        continue;
      }
    }

    const dedupeKey = `${entityType}:${entityId}:${r.action_type}`;
    if (seen.has(dedupeKey)) { drop(r, "duplicate"); continue; }
    seen.add(dedupeKey);
    const cautions = cautionsFor(r.action_type, targetEntity, facts);

    const urgency = notDelivering && r.urgency === "now" ? "soon" : r.urgency;
    out.push({
      entityType,
      entityId,
      actionType: r.action_type,
      severity: mapActionSeverity(URGENCY_SEVERITY[urgency] || "info"),
      reasoning: named(r.why),
      priorityRank: Number.isFinite(r.priority_rank) ? r.priority_rank : null,
      proposedValue: changeSpec(r, named),
      signalData: {
        source: "on_demand_report",
        target_ref: r.target_ref || null,
        urgency: urgency || null,
        goal: named(r.goal) || null,
        // Blot's specific card title (distinguishes two moves of the same action_type);
        // the card falls back to a generic per-action label when absent.
        title: named(r.title) || null,
        // Non-empty = this move is one step of a single decision (see group integrity below).
        group_id: (typeof r.group_id === "string" && r.group_id.trim()) || null,
        // What the owner should weigh before approving (few results, still learning, profit
        // unconfirmed, not running). Shown on the card; empty when there is nothing to flag.
        ...(cautions.length ? { cautions } : {}),
      },
    });
  }
  const actions = dropBrokenGroups(out, recs, drops);
  return { actions, drops };
}

/**
 * The owner reads a card's title, why and goal, and "adset:0" means nothing to them. The prompt
 * asks for names, and the model still slips a ref in now and then (seen 2026-10-28 in a pause
 * card), so the swap is made here. A ref with no entity behind it is left as written.
 */
export function nameRefs(text, adsets = [], ads = []) {
  if (typeof text !== "string") return text;
  // "Pause Studio Hero Shot (ad:1)": a ref in brackets labels a name already written, so it goes.
  return text.replace(/\s*\((?:adset|ad):\d+\)/g, "").replace(/\b(adset|ad):(\d+)\b/g, (match, kind, idx) => {
    const entity = (kind === "adset" ? adsets : ads)[Number(idx)];
    return entity?.name || match;
  });
}

/**
 * Group integrity — a linked move survives whole or not at all.
 *
 * ⚠️ EVERY FILTER ABOVE DROPS ONE RECOMMENDATION AT A TIME, AND A GROUP IS NOT ONE
 * RECOMMENDATION. Consolidation reaches here as a pause plus a budget move; if the pause
 * fails the significance floor and the raise does not, the naive result is a lone "raise
 * the budget" card whose own `why` argues for pooling two ad sets that are both still
 * running. That is not a smaller version of the advice — it is the half that spends more
 * money without fixing anything, presented with the confidence of the whole.
 *
 * So the unit of survival is the group. This runs LAST, after every per-move gate, and
 * removes any group that did not come through intact. A group of one is also broken: the
 * model declared a dependency, and a dependency with nothing to depend on means the other
 * half was dropped for cause.
 *
 * Deliberately silent to the owner (a dropped group simply is not on the board) but noisy
 * in the log, because "Blot reasoned to consolidation and the owner never saw it" is
 * invisible from the outside and would otherwise look like the model never suggested it.
 */
function dropBrokenGroups(actions, recs, drops = []) {
  const counts = new Map();
  for (const a of actions) {
    const g = a.signalData?.group_id;
    if (g) counts.set(g, (counts.get(g) || 0) + 1);
  }
  // What the model ASKED for, so we can tell "one member was filtered" from "the model
  // only ever emitted one" — both are dropped, but only the first is a real loss.
  const asked = new Map();
  for (const r of recs || []) {
    const g = typeof r.group_id === "string" ? r.group_id.trim() : "";
    if (g) asked.set(g, (asked.get(g) || 0) + 1);
  }
  const broken = new Set([...counts].filter(([g, n]) => n < 2 || n < asked.get(g)).map(([g]) => g));
  if (!broken.size) return actions;
  for (const g of broken) {
    console.warn(
      `[guard] dropped linked group "${g}": ${counts.get(g)} of ${asked.get(g) || 0} moves survived. ` +
      "Half a linked move is worse than none, so the whole group was withheld.",
    );
  }
  for (const a of actions) {
    const g = a.signalData?.group_id;
    if (!broken.has(g)) continue;
    drops.push({ rule: "broken_group", action_type: a.actionType, target_ref: a.signalData?.target_ref || null, title: a.signalData?.title || null, why: a.reasoning || null, detail: `${counts.get(g)} of ${asked.get(g) || 0} moves in "${g}" could run` });
  }
  return actions.filter((a) => !broken.has(a.signalData?.group_id));
}
