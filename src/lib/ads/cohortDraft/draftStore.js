/**
 * draftStore — the ONLY door to a plan's ads and its build session.
 *
 * A plan's ads are rows in ad_creatives, one per ad (its current version). The build
 * session (locked_state: phase, lease, per-ad locks) stays on creative_cohort_drafts.
 * Callers still get the shape they always had — `{ creatives, locked_state }` — so the
 * screens and the generation code read exactly what they read before.
 *
 * ⚠️ WHY ROWS. The ads used to be one array on the session row, so every save — even of
 * one ad, even of just the build progress — read every ad and wrote every ad back. Two
 * saves that overlapped silently undid each other: a picture that landed mid-build was
 * wiped by the progress write that followed it. Now each ad saves itself and progress
 * saves only progress (draftSave.js).
 *
 * ⚠️ creative_cohort_drafts.creatives IS A COPY during the switch-over, rebuilt from the
 * rows after every save, for readers not moved yet. The rows are the truth. Never read
 * the copy in new code; it is dropped once nothing does.
 */

export const DRAFT_SESSION_COLUMNS = "id, plan_id, user_id, locked_state, created_at, updated_at";
const AD_COLUMNS = "id, plan_id, ad_index, body, updated_at";

/** Current (not superseded) ad rows of some plans, in ad order. */
export async function loadAdRows(supabase, userId, planIds) {
  const plans = [...new Set((planIds || []).filter(Boolean))];
  if (!plans.length) return [];
  let q = supabase.from("ad_creatives").select(AD_COLUMNS).in("plan_id", plans).is("superseded_at", null);
  if (userId) q = q.eq("user_id", userId);
  const { data, error } = await q.order("ad_index", { ascending: true });
  if (error) throw new Error(`ad_creatives read failed: ${error.message}`);
  return data || [];
}

/**
 * Any ad versions by row id, current or superseded — what a launched ad showed. Keyed by id.
 *
 * @returns {Promise<Map<string, { id, plan_id, campaign_id, ad_index, body, origin, superseded_at }>>}
 */
export async function loadCreativesById(supabase, userId, ids) {
  const want = [...new Set((ids || []).filter(Boolean))];
  if (!want.length) return new Map();
  let q = supabase.from("ad_creatives")
    .select("id, plan_id, campaign_id, ad_index, body, origin, superseded_at").in("id", want);
  if (userId) q = q.eq("user_id", userId);
  const { data, error } = await q;
  if (error) throw new Error(`ad_creatives read failed: ${error.message}`);
  return new Map((data || []).map((r) => [r.id, r]));
}

/** A row's body as the code uses it. The row's slot is the truth for ad_index. */
export const creativeOf = (row) => ({ ...(row.body || {}), ad_index: row.ad_index });

/**
 * The full draft for one plan, or null when it has neither a session nor an ad.
 *
 * @returns {Promise<null | { id, plan_id, user_id, creatives, locked_state, created_at,
 *   updated_at, creative_ids: Record<number, string> }>} — `updated_at` is the latest of the
 *   session and any ad, so "recently touched" still means any change to the draft.
 */
export async function loadDraftRow(supabase, userId, planId) {
  const [{ data: session }, rows] = await Promise.all([
    supabase.from("creative_cohort_drafts").select(DRAFT_SESSION_COLUMNS)
      .eq("plan_id", planId).eq("user_id", userId).maybeSingle(),
    loadAdRows(supabase, userId, [planId]),
  ]);
  if (!session && !rows.length) return null;
  const stamps = [session?.updated_at, ...rows.map((r) => r.updated_at)].filter(Boolean).sort();
  return {
    id: session?.id || null,
    plan_id: planId,
    user_id: userId,
    creatives: rows.map(creativeOf),
    locked_state: session?.locked_state || {},
    created_at: session?.created_at || null,
    updated_at: stamps[stamps.length - 1] || null,
    creative_ids: Object.fromEntries(rows.map((r) => [r.ad_index, r.id])),
  };
}

/** `{ creatives, locked_state }` for one plan, empty when nothing exists yet. */
export async function loadDraft(supabase, userId, planId) {
  const row = await loadDraftRow(supabase, userId, planId);
  return { creatives: row?.creatives || [], locked_state: row?.locked_state || {} };
}

/** Just the build session's locked_state — no ad rows read. */
export async function loadLockedState(supabase, userId, planId) {
  const { data } = await supabase.from("creative_cohort_drafts").select("locked_state")
    .eq("plan_id", planId).eq("user_id", userId).maybeSingle();
  return data?.locked_state || {};
}

/**
 * Every listed plan's ads, for readers that look across plans (research, format coverage,
 * the creative ledger). `updated_at` is the latest ad change in that plan.
 *
 * @returns {Promise<Array<{ plan_id, creatives, creative_ids: Record<number, string>, updated_at }>>}
 */
export async function loadDraftsForPlans(supabase, userId, planIds) {
  const rows = await loadAdRows(supabase, userId, planIds);
  const byPlan = new Map();
  for (const r of rows) {
    if (!byPlan.has(r.plan_id)) byPlan.set(r.plan_id, { plan_id: r.plan_id, creatives: [], creative_ids: {}, updated_at: null });
    const d = byPlan.get(r.plan_id);
    d.creatives.push(creativeOf(r));
    d.creative_ids[r.ad_index] = r.id;
    if (!d.updated_at || r.updated_at > d.updated_at) d.updated_at = r.updated_at;
  }
  return [...byPlan.values()];
}
