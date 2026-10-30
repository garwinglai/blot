/**
 * The persistent worklist: the cards still open on the owner's board, which every analysis
 * reconciles rather than replaces. Blot sees each card, then keeps it (re-ranked, its reason or
 * its change rewritten when today's data calls for it) or clears it with a reason.
 *
 * ⚠️ BLOT DECIDES WHAT HAPPENS TO A CARD, NOT CODE. A card outlives the read that wrote it, and
 * the campaign moves underneath it: the owner changes a budget in Ads Manager, pauses the ad a
 * card was about, or the numbers recover. Owner's call (2026-10-28): each read can retire a card
 * or adjust its recommendation to fit what changed, whichever it would recommend now. So the
 * read is shown each card's exact change beside today's facts, and can rewrite that change
 * (`revised_change`) the same way it rewrites the reason (`revised_why`). No age limit and no
 * rule retires a card on its own.
 */

import { lifecycleDedupeKey } from "@/services/analysis/lifecycleUpsert";
import { ledgerDedupeKey } from "@/services/analysis/ledgerUpsert";
import { daysSince } from "@/lib/utils/dateFormat";
import { changeSpec } from "./changeSpec";
import { nameRefs } from "./guard";

const EMPTY = { items: [], byRef: {}, moveKeys: new Set(), openMoves: new Map(), ledgerKeys: new Set(), ledgerRows: [] };

// The why a card shows the owner, trimmed for the prompt. Bounded because it is spent on EVERY
// open card every run and its only job is to let Blot notice a reason this read has outdated —
// a sentence or two is enough to recognise a stale claim, and the full text buys nothing.
function cardWhy(text) {
  const s = (text || "").trim();
  if (!s) return null;
  return s.length > 240 ? `${s.slice(0, 240)}…` : s;
}

/**
 * A card's exact change in the shape the read writes `change` (dollars, not cents), so it can
 * compare the card with today's facts and answer in the same terms. null when the card holds none.
 */
export function cardChange(spec) {
  if (!spec || typeof spec !== "object") return null;
  const out = {};
  if (spec.summary) out.summary = spec.summary;
  if (spec.budget_cents) out.budget = spec.budget_cents / 100;
  if (spec.audience) out.audience = spec.audience;
  if (spec.age_min) out.age_min = spec.age_min;
  if (spec.age_max) out.age_max = spec.age_max;
  // One card holds one kind of target, in the read's own `targets` words.
  const targets = [
    ...(spec.publisher_platforms || []),
    ...(typeof spec.advantage_audience === "boolean" ? [spec.advantage_audience ? "advantage_on" : "advantage_off"] : []),
    ...(spec.genders ? [spec.genders === "all" ? "all_genders" : spec.genders] : []),
    ...(spec.countries || []),
    ...(spec.us_states || []).map((st) => `US-${st}`),
  ];
  if (targets.length) out.targets = targets;
  return Object.keys(out).length ? out : null;
}

/** Which ad or ad set a card is about, as today's facts name it, or "campaign". */
function cardTarget(entityType, entityId, facts) {
  if (entityType === "campaign" || !entityId) return "campaign";
  const pool = entityType === "adset" ? facts?.ad_sets : entityType === "ad" ? facts?.ads : null;
  const hit = (pool || []).find((e) => e.id === entityId);
  return hit ? `${hit.ref} (${hit.name})` : `${entityType} no longer in this campaign's data`;
}

/**
 * The open cards for this campaign. `items` go to the read (short handles w1, w2…), `byRef`
 * resolves a handle to its row, and the keys stop the upserts re-inserting a card Blot kept.
 * Best-effort: any failure yields an empty board.
 */
export async function loadOpenWorklist(adminClient, userId, metaCampaignId, facts = null) {
  try {
    const [moves, ledger] = await Promise.all([
      adminClient
        .from("lifecycle_actions")
        // `reasoning` and `proposed_value` are the why and the exact change each card shows the
        // owner. Blot can only correct what it is shown.
        .select("id, entity_type, entity_id, action_type, priority_rank, signal_data, reasoning, proposed_value, created_at")
        .eq("user_id", userId)
        .eq("campaign_id", metaCampaignId)
        .eq("status", "pending")
        .eq("signal_data->>source", "on_demand_report")
        // ⚠️ An unordered select is not a stable order — Postgres relocates a row when it is
        // updated, and applyWorklistDecisions updates these every run. The `w1/w2/w3` handles are
        // assigned by iteration order, so without this a card silently changes ref between runs.
        .order("created_at")
        .order("id"),
      adminClient
        .from("analysis_ledger")
        // `signal_data` carries the fact_key the model DECLARED when it wrote the card; the
        // top-level `fact_key` column only fills in once the owner answers. ledgerDedupeKey needs
        // the declared one or a re-emitted question duplicates its own open card.
        .select("id, kind, title, detail, fact_key, signal_data, priority_rank, created_at")
        .eq("user_id", userId)
        .eq("campaign_id", metaCampaignId)
        .eq("status", "open")
        .eq("signal_data->>source", "on_demand_report")
        .order("created_at")
        .order("id"), // stable refs across runs — see the note above
    ]);
    const items = [];
    const byRef = {};
    const moveKeys = new Set();
    const openMoves = new Map();
    const ledgerKeys = new Set();
    let n = 0;
    for (const m of moves.data || []) {
      const ref = `w${++n}`;
      const key = lifecycleDedupeKey(m.entity_type, m.entity_id, m.action_type);
      byRef[ref] = { id: m.id, table: "lifecycle_actions", action_type: m.action_type };
      moveKeys.add(key);
      openMoves.set(key, m.id);
      const change = cardChange(m.proposed_value);
      items.push({
        ref, type: "move", action_type: m.action_type, on: cardTarget(m.entity_type, m.entity_id, facts),
        title: m.signal_data?.title || m.action_type, why: cardWhy(m.reasoning),
        ...(change ? { change } : {}),
        priority_rank: m.priority_rank ?? null, age_days: daysSince(m.created_at),
      });
    }
    for (const l of ledger.data || []) {
      const ref = `w${++n}`;
      byRef[ref] = { id: l.id, table: "analysis_ledger" };
      ledgerKeys.add(ledgerDedupeKey(l));
      const type = l.kind === "question" ? "question" : l.kind === "manual_task" ? "task" : "check";
      items.push({ ref, type, title: l.title, why: cardWhy(l.detail), priority_rank: l.priority_rank ?? null, age_days: daysSince(l.created_at) });
    }
    // The raw rows ride along so a page card already on the board can be given this run's read
    // (pageAuditPatches). They are selected anyway — carrying them costs nothing.
    return { items, byRef, moveKeys, openMoves, ledgerKeys, ledgerRows: ledger.data || [] };
  } catch {
    return EMPTY;
  }
}

export const emptyWorklist = () => ({ ...EMPTY, moveKeys: new Set(), openMoves: new Map(), ledgerKeys: new Set() });

// The column each table keeps a card's stated REASON in. They disagree by table, so an amendment
// has to route: ledgerUpsert writes `detail` (from an advisory's `why`), lifecycleUpsert writes
// `reasoning`. Writing the wrong one would silently no-op the amendment.
const WHY_COLUMN = { analysis_ledger: "detail", lifecycle_actions: "reasoning" };

/**
 * One worklist decision as the row update it makes, or null for none. Pure, so it can be tested.
 * A cleared card keeps the why and change it left with: its reason for leaving is `clear_reason`,
 * and rewriting what it carried on the way out would edit history rather than correct the board.
 */
export function worklistUpdate(w, target, { runAt, named = (s) => s } = {}) {
  const update = {};
  if (w.cleared) {
    // No re-rank: a retired card leaves the board, so its rank says nothing.
    update.status = "cleared";
    update.resolved_at = runAt;
    if (w.clear_reason) update.resolution_reason = named(w.clear_reason);
    return update;
  }
  if (Number.isFinite(w.priority_rank)) update.priority_rank = w.priority_rank;
  const whyColumn = WHY_COLUMN[target.table];
  if (whyColumn && typeof w.revised_why === "string" && w.revised_why.trim()) update[whyColumn] = named(w.revised_why.trim());
  // A new change replaces the card's whole change, the way a new recommendation would write it.
  if (target.table === "lifecycle_actions" && typeof w.revised_change?.summary === "string" && w.revised_change.summary.trim()) {
    update.proposed_value = changeSpec({ action_type: target.action_type, change: w.revised_change }, named);
  }
  return Object.keys(update).length ? update : null;
}

/**
 * Apply Blot's keep / amend / clear decisions (analysis.worklist) to the open cards it was shown.
 * A card it did not rule on persists untouched (nothing drops by omission), and is logged, since
 * "skipped" and "kept on purpose" look the same from the board.
 */
export async function applyWorklistDecisions(adminClient, userId, worklist = [], byRef = {}, runAt, facts = null) {
  const named = (s) => nameRefs(s, facts?.ad_sets || [], facts?.ads || []);
  const decided = new Set();
  for (const w of worklist || []) {
    const target = byRef[w?.ref];
    if (!target) continue;
    decided.add(w.ref);
    const update = worklistUpdate(w, target, { runAt, named });
    if (!update) continue;
    await adminClient.from(target.table).update(update).eq("id", target.id).eq("user_id", userId);
  }
  const skipped = Object.keys(byRef).filter((ref) => !decided.has(ref));
  if (skipped.length) console.warn(`[worklist] the read left ${skipped.length} open card(s) undecided: ${skipped.join(", ")}`);
}

/**
 * A move the read recommended again while its card is still open. Its new change and reason are
 * this run's decision, so they update that card instead of being dropped; the card is not
 * duplicated (lifecycleUpsert skips re-inserting open keys).
 */
export async function reviseOpenMoves(adminClient, userId, actions, openMoves, campaignId) {
  for (const a of actions) {
    const id = openMoves.get(lifecycleDedupeKey(a.entityType, a.entityId || campaignId, a.actionType));
    if (!id) continue;
    const update = { reasoning: a.reasoning, ...(a.priorityRank != null ? { priority_rank: a.priorityRank } : {}) };
    if (a.proposedValue && Object.keys(a.proposedValue).length) update.proposed_value = a.proposedValue;
    // The card's cautions describe today's facts (an ad with 4 results last week may have 12 now),
    // so they are replaced, not kept. The rest of signal_data (executed, dismissals) is the card's own.
    const { data: row } = await adminClient.from("lifecycle_actions").select("signal_data").eq("id", id).eq("user_id", userId).maybeSingle();
    if (row) {
      const { cautions: _old, ...rest } = row.signal_data || {};
      update.signal_data = { ...rest, ...(a.signalData?.cautions?.length ? { cautions: a.signalData.cautions } : {}) };
    }
    await adminClient.from("lifecycle_actions").update(update).eq("id", id).eq("user_id", userId);
  }
}
