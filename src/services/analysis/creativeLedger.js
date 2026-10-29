/**
 * Every creative ever BUILT for a campaign — not just the ones still running.
 *
 * The game is testing creatives, so the record of what has been tried is the
 * asset that compounds. creativeHistoryContext joins on the ads Meta currently
 * returns, so the moment an ad is paused, archived or deleted it drops out of
 * Blot's memory — and one that was generated but never pushed was never in it.
 *
 * TWO HOMES, ONE ENTRY PER CREATIVE:
 *   - the plans' drafts (draftStore) — every creative built for the campaign.
 *   - meta_ads — what each one became on Meta (loadLaunchedAds). A creative that
 *     launched into two ad sets is ONE entry with two Meta ads.
 *
 * ⚠️ THIS LISTED EVERY LAUNCHED AD TWICE. It read the drafts AND the launch photocopy
 * (generated_ads) and never joined them, so each launched ad appeared once with its
 * words marked "never ran" and once with its Meta id and "(no copy recorded)". Blot
 * then told an owner a second version of their winning ad "was built and never ran"
 * (live 2026-10-28). A draft is launched exactly when meta_ads says so.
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
import { loadLaunchedAds } from "@/services/metaAds/loadLaunchedAds";
import { loadDraftsForPlans } from "@/lib/ads/cohortDraft/draftStore";
import { loadEditSplits, beforeEdit } from "@/services/metaAds/editSplits";

const MAX_CREATIVES = 40;

/**
 * @param {Object} supabase — user-scoped client
 * @param {string} userId
 * @param {string} campaignId — the internal campaigns.id OR the Meta campaign id;
 *        resolved to the internal one, which is what campaign_entity_id holds
 * @returns {Promise<Array<{ad_ids, angle, hook, headline, primary_text, pushed, built_at}>>}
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

    const drafts = planIds.length ? await loadDraftsForPlans(supabase, userId, planIds) : [];
    const launched = await loadLaunchedAds(supabase, userId, { campaignId: entityId });
    const ledger = withSplits(ledgerEntries({ drafts, launched }), await loadEditSplits(supabase, userId, launched));
    if (!ledger.length) {
      // An empty ledger and a campaign with genuinely no history are the same
      // silence downstream, and Blot reads that silence as "nothing tested". Say
      // which one this is, or diagnosing it is guesswork.
      dogfoodLog(`[creativeLedger] campaign ${entityId}: nothing built (${planIds.length} plan(s), ${launched.length} Meta ad(s))`);
      return [];
    }
    const out = ledger.slice(0, MAX_CREATIVES);
    dogfoodLog(`[creativeLedger] campaign ${entityId}: ${out.length} creatives (${out.filter((c) => c.pushed).length} reached Meta as ${launched.length} ad(s)) across ${planIds.length} plan(s)`);
    return out;
  } catch (err) {
    console.error("[fetchCreativeLedger] Failed:", err.message);
    return [];
  }
}

/**
 * One entry per creative, pure. A built draft is launched when a Meta ad showed it: matched
 * by the creative's own row id (any of the ad's versions), else — for an ad recorded before
 * versions existed — by plan and ad number. A Meta ad with no draft behind it (added from
 * chat, or its draft is gone) is its own entry. Launched first — they carry the money, and
 * an idea with real spend behind it is the more useful thing to read at the top of the list.
 */
export function ledgerEntries({ drafts = [], launched = [] }) {
  const byKey = new Map();
  const keyOfId = new Map();
  for (const d of drafts) {
    for (const c of Array.isArray(d.creatives) ? d.creatives : []) {
      // A box only counts as BUILT once something is bound to it. A seeded box
      // with an angle and no picture is a slot, not a creative, and listing it
      // as tested would be the same lie the old block told in reverse.
      if (!(c?.asset_id || (c?.cards || []).length)) continue;
      const key = `${d.plan_id}:${c.ad_index}`;
      const id = d.creative_ids?.[c.ad_index];
      if (id) keyOfId.set(id, key);
      byKey.set(key, {
        ad_ids: [],
        angle: c?.angle?.label || null,
        hook: c?.angle?.hook || null,
        headline: firstCopy(c?.copy?.headlines),
        primary_text: firstCopy(c?.copy?.primary_texts),
        pushed: false,
        built_at: d.updated_at || null,
      });
    }
  }
  const unmatched = [];
  for (const ad of launched) {
    const viaVersion = (ad.versions || []).map((v) => keyOfId.get(v.creative_id)).find(Boolean);
    const entry = byKey.get(viaVersion || (ad.versions?.length ? null : `${ad.plan_id}:${ad.ad_index}`));
    if (entry) {
      entry.ad_ids.push(ad.meta_ad_id);
      entry.pushed = true;
      continue;
    }
    unmatched.push({
      ad_ids: [ad.meta_ad_id],
      angle: ad.creative?.angle || ad.strategy?.angle_label || null,
      hook: ad.creative?.hook || null,
      headline: ad.creative?.headline || ad.name || null,
      primary_text: ad.creative?.primary_text || null,
      pushed: true,
      built_at: ad.launched_at || null,
    });
  }
  const all = [...byKey.values(), ...unmatched];
  return [...all.filter((c) => c.pushed), ...all.filter((c) => !c.pushed)];
}

/** Each entry's edited Meta ads, with their since-edit results and pre-edit words. Pure. */
export function withSplits(entries, splits) {
  if (!splits?.size) return entries;
  return entries.map((c) => {
    const found = (c.ad_ids || []).map((id) => (splits.has(String(id)) ? { ad_id: String(id), ...splits.get(String(id)) } : null)).filter(Boolean);
    return found.length ? { ...c, splits: found } : c;
  });
}

/** Cohort copy rows are [{ text }] arrays. */
function firstCopy(arr) {
  for (const v of Array.isArray(arr) ? arr : []) {
    if (typeof v?.text === "string" && v.text.trim()) return v.text.trim();
  }
  return null;
}

/**
 * The block Blot reads before proposing a new angle.
 *
 * `liveById` carries the money for creatives that actually ran, keyed by Meta ad
 * id; a creative's money is the sum over every Meta ad it became. Everything else
 * comes from the ledger, so a killed ad keeps its line.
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
    const live = items.map((c) => liveFor(c, liveById));
    // ⚠️ RAN MEANS LAUNCHED, NOT "LIVE NUMBERS CAME BACK". Counting only the ones with live
    // data called an angle that ran "none ever ran ... UNTESTED" the moment the Meta read
    // failed or the ad aged out of it — the same false "never ran", from the other side.
    const ranCount = items.filter((c) => c.pushed).length;
    const anyLive = live.some(Boolean);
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
      } else if (anyLive) {
        head += " | no spend recorded yet";
      } else {
        head += " | its spend could not be read right now";
      }
    }

    const rows = items.map((c, i) => {
      const l = live[i];
      const label = c.headline || c.hook || "(no copy recorded)";
      let r = `\n  - "${truncate(label, 90)}"`;
      if (c.ad_ids?.length) r += ` [ad ${c.ad_ids.join(", ad ")}]`;
      if (!c.pushed) r += " — never ran";
      else if (c.splits?.length && l) r += editedLine(c.splits, l, dollars);
      else if (l && (l.spend_cents || 0) > 0) {
        const cpa = l.conversions > 0 ? l.spend_cents / l.conversions : null;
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

/**
 * An edited ad's money, split at its edit: the current words get what came after, the words
 * it had before keep the rest. Meta's lifetime totals mix both, and read whole they credit the
 * new words with the old words' spend.
 */
function editedLine(splits, lifetime, dollars) {
  const since = splits.reduce((t, s) => ({ spend_cents: t.spend_cents + s.since.spend_cents, conversions: t.conversions + s.since.conversions }), { spend_cents: 0, conversions: 0 });
  const before = beforeEdit(lifetime, { since });
  const when = splits.map((s) => s.edited_at).sort().at(-1);
  const prev = splits.find((s) => s.previous)?.previous;
  const money = (m) => `${dollars(m.spend_cents)}, ${m.conversions} result${m.conversions === 1 ? "" : "s"}`;
  let r = ` — edited ${shortDate(when)}. With these words since then: ${money(since)}`;
  const was = prev?.headline || prev?.hook;
  r += `\n    before the edit${was ? ` it said "${truncate(was, 90)}"` : ""}: ${money(before)}`;
  return r;
}

const shortDate = (iso) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

/** A creative's live money, summed across every Meta ad it became. Null when none came back. */
function liveFor(c, liveById) {
  const found = (c.ad_ids || []).map((id) => liveById[String(id)]).filter(Boolean);
  if (!found.length) return null;
  return {
    spend_cents: found.reduce((t, l) => t + (l.spend_cents || 0), 0),
    conversions: found.reduce((t, l) => t + (l.conversions || 0), 0),
  };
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
