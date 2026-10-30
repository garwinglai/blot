/**
 * draftSave — the write half of draftStore.
 *
 * saveCreatives writes ONLY the ads that changed. Hand it the array you loaded (`base`)
 * alongside the one you want, and an ad you did not touch is not written even if someone
 * else changed it in the meantime — which is the lost update the single-array store made
 * routine. Without `base` it replaces the plan's ads with `next` (seeding a plan).
 *
 * saveLockedState writes the build session alone. Progress, the lease and the stop flag
 * used to be saved by rewriting every ad, so each progress tick could undo a picture that
 * had just landed.
 *
 * ⚠️ AN AD THAT RAN IS NEVER REWRITTEN OR REMOVED HERE. Its row is what meta_ad_versions
 * says ran; rewriting it would credit new words with old spend. Changing a live ad goes
 * through Meta (the live-ad edit), which records a new version. Asked to, this throws
 * CreativeLaunchedError so the caller can say so instead of saving something Meta never got.
 */

import { reconcileStatuses } from "./cohortDraftShape";
import { loadAdRows, creativeOf, loadLockedState, DRAFT_SESSION_COLUMNS } from "./draftStore";

export class CreativeLaunchedError extends Error {
  constructor(adIndexes) {
    super(`Ad ${adIndexes.join(", ")} is live on Meta, so it can't be changed or removed here.`);
    this.code = "creative_launched";
    this.adIndexes = adIndexes;
  }
}

/** Postgres unique violation: another save took this ad's number first. */
export const isAdIndexTaken = (err) => err?.code === "23505" || /ad_creatives_current_/.test(err?.message || "");

/**
 * @param {Object} supabase
 * @param {string} userId
 * @param {string} planId
 * @param {Object[]} next — the plan's ads as they should be
 * @param {{ base?: Object[]|null, lockedState?: Object }} [opts] — base: the ads you loaded;
 *   lockedState: write the session too (omit to leave it as it is)
 * @returns {Promise<Object>} the draft row: { id, plan_id, user_id, creatives, locked_state, created_at, updated_at }
 */
export async function saveCreatives(supabase, userId, planId, next, { base = null, lockedState } = {}) {
  const wanted = reconcileStatuses(next || []);
  const indexes = wanted.map((c) => c?.ad_index);
  if (indexes.some((i) => !Number.isInteger(i))) throw new Error("Every ad needs a whole-number ad_index.");
  if (new Set(indexes).size !== indexes.length) throw new Error("Two ads share one ad_index.");

  const rows = await loadAdRows(supabase, userId, [planId]);
  const rowAt = new Map(rows.map((r) => [r.ad_index, r]));
  const before = new Map(
    (base ? reconcileStatuses(base) : rows.map(creativeOf)).map((c) => [c.ad_index, c]),
  );
  const wantedAt = new Map(wanted.map((c) => [c.ad_index, c]));

  const inserts = [];
  const updates = [];
  for (const c of wanted) {
    const row = rowAt.get(c.ad_index);
    if (!row) inserts.push(c);
    else if (!sameCreative(before.has(c.ad_index) ? before.get(c.ad_index) : creativeOf(row), c)) updates.push({ row, c });
  }
  // Removed = something the caller had (or, replacing, something stored) that it no longer wants.
  const removes = [...before.keys()].filter((i) => !wantedAt.has(i) && rowAt.has(i)).map((i) => rowAt.get(i));

  const launched = await launchedAdIndexes(supabase, [...updates.map((u) => u.row), ...removes]);
  if (launched.length) throw new CreativeLaunchedError(launched);

  if (inserts.length) {
    const { error } = await supabase.from("ad_creatives").insert(
      inserts.map((c) => ({ user_id: userId, plan_id: planId, ad_index: c.ad_index, body: c })),
    );
    if (error) throw Object.assign(new Error(error.message), { code: error.code });
  }
  await Promise.all(updates.map(async ({ row, c }) => {
    const { error } = await supabase.from("ad_creatives").update({ body: c }).eq("id", row.id).eq("user_id", userId);
    if (error) throw new Error(error.message);
  }));
  if (removes.length) {
    const { error } = await supabase.from("ad_creatives").delete().in("id", removes.map((r) => r.id)).eq("user_id", userId);
    if (error) throw new Error(error.message);
  }

  // A removed ad's per-ad locks go with it, or the next ad given that number inherits them.
  let session = lockedState;
  if (removes.length) {
    session = { ...(session ?? (await loadLockedState(supabase, userId, planId))) };
    for (const r of removes) delete session[String(r.ad_index)];
  }
  return writeSession(supabase, userId, planId, session);
}

/** Write the build session alone. Never touches an ad. */
export async function saveLockedState(supabase, userId, planId, lockedState) {
  const { data, error } = await supabase.from("creative_cohort_drafts")
    .upsert({ plan_id: planId, user_id: userId, locked_state: lockedState || {}, updated_at: new Date().toISOString() }, { onConflict: "plan_id" })
    .select("locked_state").single();
  if (error) throw new Error(error.message);
  return data.locked_state;
}

/** Delete a plan's draft: its unlaunched ads and its session. */
export async function deleteDraft(supabase, userId, planId) {
  const rows = await loadAdRows(supabase, userId, [planId]);
  const launched = await launchedAdIndexes(supabase, rows);
  if (launched.length) throw new CreativeLaunchedError(launched);
  if (rows.length) {
    const { error } = await supabase.from("ad_creatives").delete().in("id", rows.map((r) => r.id)).eq("user_id", userId);
    if (error) throw new Error(error.message);
  }
  const { error } = await supabase.from("creative_cohort_drafts").delete().eq("plan_id", planId).eq("user_id", userId);
  if (error) throw new Error(error.message);
}

/**
 * The session row, and the draft as the caller expects it back. `lockedState` undefined
 * leaves the session as stored. Also stamps updated_at, which "was this draft touched
 * recently" reads (the stranded-build cron). The ads themselves live only in ad_creatives.
 */
async function writeSession(supabase, userId, planId, lockedState) {
  const rows = await loadAdRows(supabase, userId, [planId]);
  const creatives = rows.map(creativeOf);
  const patch = { plan_id: planId, user_id: userId, updated_at: new Date().toISOString() };
  if (lockedState !== undefined) patch.locked_state = lockedState || {};
  const { data, error } = await supabase.from("creative_cohort_drafts")
    .upsert(patch, { onConflict: "plan_id" }).select(DRAFT_SESSION_COLUMNS).single();
  if (error) throw new Error(error.message);
  return { ...data, creatives, creative_ids: Object.fromEntries(rows.map((r) => [r.ad_index, r.id])) };
}

/** ad_index of every given row that some Meta ad showed. */
async function launchedAdIndexes(supabase, rows) {
  if (!rows.length) return [];
  const { data, error } = await supabase.from("meta_ad_versions").select("creative_id")
    .in("creative_id", rows.map((r) => r.id));
  if (error) throw new Error(`meta_ad_versions read failed: ${error.message}`);
  const ran = new Set((data || []).map((v) => v.creative_id));
  return rows.filter((r) => ran.has(r.id)).map((r) => r.ad_index).sort((a, b) => a - b);
}

/** Same ad, whatever order its keys came back in. */
export function sameCreative(a, b) {
  return stable(a) === stable(b);
}

function stable(v) {
  if (Array.isArray(v)) return `[${v.map(stable).join(",")}]`;
  if (v && typeof v === "object") {
    return `{${Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${stable(v[k])}`).join(",")}}`;
  }
  return JSON.stringify(v ?? null);
}
