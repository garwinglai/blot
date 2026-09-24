/**
 * What this plan launched without, and what has since been handled.
 *
 * ⚠️ THE COMMITMENT CANNOT ANSWER THIS AND MUST NOT TRY. `fix_before_launch` and `still_open` are
 * immutable on purpose (see planCommitment.js): they are what the owner was TOLD, and a read months
 * later grades Blot against exactly that. Editing them to mark one handled would destroy the only
 * record of what Blot said at the time.
 *
 * So resolution is a separate, evolving map beside it — and the commitment's immutability is what
 * makes that safe, because an item's position in its list never moves and so can be its id.
 *
 * ⚠️ WITHOUT THIS THE PLAN HAD NO MEMORY OF BEING FIXED. Owner question 2026-09-23, asked about the
 * handoff message: if they fix what Blot recommended and tell it, does the plan remember? It did
 * not. Blot would raise the same landing page on the next turn, and the first analysis would report
 * it as something the campaign launched without — the owner corrected twice for work they had
 * already done.
 *
 * Pure. The caller persists, exactly like withCommitment.
 */

import { readCommitment } from "@/lib/ads/plan/planCommitment";

/** Where resolution lives on plan_data, beside `commitment` rather than inside it. */
export const SETTLED_KEY = "settled_items";

const str = (v) => (typeof v === "string" && v.trim() ? v.trim() : null);

function settledMap(planData) {
  const m = planData?.[SETTLED_KEY];
  return m && typeof m === "object" && !Array.isArray(m) ? m : {};
}

/**
 * Every open item, with a stable id and whether it has been settled.
 *
 * ⚠️ THE ID IS THE ITEM'S POSITION, NOT ITS TEXT. Matching on the problem sentence would mean a
 * model repeating an 80-character string back verbatim to close it, and the first near-miss writes
 * a resolution against nothing while reporting success. Positions in an immutable list cannot
 * drift.
 */
export function readOpenItems(planData) {
  const c = readCommitment(planData);
  if (!c) return [];
  const settled = settledMap(planData);
  const rows = [
    ...(c.fix_before_launch || []).map((f, i) => ({ id: `fix:${i}`, kind: "fix", what: str(f?.problem), next: str(f?.fix) })),
    ...(c.still_open || []).map((s, i) => ({ id: `open:${i}`, kind: "open", what: str(s?.missing), next: str(s?.changes) })),
  ];
  return rows.filter((r) => r.what).map((r) => {
    const s = settled[r.id];
    return { ...r, settled: s ? { how: str(s.how), at: str(s.at) } : null };
  });
}

/**
 * Mark one item handled.
 *
 * Returns the SAME reference when there is nothing to write — an id that is not on this plan's own
 * commitment, or an item already settled — so a caller can skip the update and a made-up id can
 * never leave a resolution behind for an item that does not exist.
 */
export function withSettledItem(planData, { id, how, at } = {}) {
  const pd = planData || {};
  const target = str(id);
  const why = str(how);
  if (!target || !why) return pd;
  if (!readOpenItems(pd).some((r) => r.id === target && !r.settled)) return pd;
  return { ...pd, [SETTLED_KEY]: { ...settledMap(pd), [target]: { how: why, at: str(at) } } };
}

/** The ones still outstanding, which is what a launch decision and a first read both want. */
export const outstandingItems = (planData) => readOpenItems(planData).filter((r) => !r.settled);
