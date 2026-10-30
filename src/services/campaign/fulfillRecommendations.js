/**
 * Close a recommendation card when the owner's change lands on Meta, and keep what was
 * actually done beside what Blot recommended.
 *
 * ⚠️ THE OWNER HAS THE LAST SAY, SO THE CARD COMPLETES EITHER WAY. Blot may recommend a 15%
 * raise and the owner ask chat for 10%. That still fulfils the card. Recording only "done"
 * would claim Blot's number ran, so `signal_data.executed` holds the change as executed and
 * whether it `differs` from `proposed_value`. Numbers only: the card words it in the
 * account's currency (MoveChange).
 */

// Which recommendation types an executed action fulfils.
export const FULFILLS_RECOMMENDATIONS = {
  scale: ["scale_budget", "reduce_budget", "budget_change_under_20pct", "budget_change_over_20pct"],
  pause: ["kill_ad", "kill_adset", "pause_campaign"],
  resume: ["unpause_campaign", "creative_rotation"],
  archive: ["kill_ad", "kill_adset"],
  edit_adset: ["placement_edit", "audience_edit", "geo_edit"],
  edit_campaign: ["bid_strategy_change"],
  add_creative: ["refresh_creative"],
  // entity_id is the ad set the new one copied, which is the ad set the card is anchored to.
  add_adset_with_creative: ["test_new_angle"],
};

// One edit_adset action carries three kinds of change, and a placement edit must not close an
// audience card on the same ad set. The Setup tab sends these same `edit` values.
const EDIT_FULFILLS = { placements: ["placement_edit"], audience: ["audience_edit"], geo: ["geo_edit"] };

/** The card types an executed action closes. */
export function fulfilledTypes(actionType, params = {}) {
  if (actionType === "edit_adset") return EDIT_FULFILLS[params.edit || "placements"] || [];
  return FULFILLS_RECOMMENDATIONS[actionType] || [];
}

const pick = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v != null && v !== ""));

/** The change as executed, from the approved card's params. */
export function executedRecord(actionType, p = {}) {
  return pick({
    action: actionType,
    entity_name: p.entity_name || null,
    from_cents: actionType === "scale" ? p.current_budget_cents : null,
    budget_cents: actionType === "scale" ? p.new_budget_cents : actionType === "add_adset_with_creative" ? p.new_daily_budget_cents : null,
    publisher_platforms: Array.isArray(p.publisher_platforms) && p.publisher_platforms.length ? p.publisher_platforms : null,
    angle: p.angle || null,
    hook: p.hook || null,
    new_adset_name: p.new_adset_name || null,
    edit: actionType === "edit_adset" ? p.edit || "placements" : null,
    ...audienceRecord(p),
  });
}

const GENDER_LABEL = { 1: "men", 2: "women" };
const firstBool = (...vals) => vals.find((v) => typeof v === "boolean") ?? null;
const list = (v) => (Array.isArray(v) && v.length ? v : null);

/**
 * Who and where the ad set reaches after the change. Blot's card sends its own terms (age_min,
 * genders_label, countries); the Setup tab sends the form's (ageMin, genders [2], intent), and
 * both close the same card, so both are read. A new ad set's ages ride as new_age_*.
 */
function audienceRecord(p) {
  const g = p.genders_label || (Array.isArray(p.genders) ? (p.genders.length === 1 ? GENDER_LABEL[p.genders[0]] : "all") : null);
  return {
    age_min: p.new_age_min || p.age_min || p.ageMin || null,
    age_max: p.new_age_max || p.age_max || p.ageMax || null,
    advantage_audience: firstBool(p.advantage_audience, p.advantage),
    genders: g || null,
    countries: list(p.countries) || (p.intent?.type === "countries" ? list(p.intent.countries) : null),
    us_states: list(p.us_states) || (p.intent?.type === "states" ? list(p.intent.states) : null),
  };
}

const sameSet = (a = [], b = []) => a.length === b.length && a.every((x) => b.includes(x));
const norm = (s) => String(s || "").trim().toLowerCase();

/** Whether what ran is not what Blot recommended, on the values both sides carry. */
export function differsFromRecommendation(proposed = {}, done = {}) {
  if (proposed.budget_cents != null && done.budget_cents != null && proposed.budget_cents !== done.budget_cents) return true;
  if (proposed.publisher_platforms && done.publisher_platforms && !sameSet(proposed.publisher_platforms, done.publisher_platforms)) return true;
  if (proposed.angle && done.angle && norm(proposed.angle) !== norm(done.angle)) return true;
  if ((proposed.age_min || null) !== (done.age_min || null) && (proposed.age_min || done.age_min)) return true;
  if ((proposed.age_max || null) !== (done.age_max || null) && (proposed.age_max || done.age_max)) return true;
  if (typeof proposed.advantage_audience === "boolean" && proposed.advantage_audience !== (done.advantage_audience ?? proposed.advantage_audience)) return true;
  if (proposed.genders && done.genders && proposed.genders !== done.genders) return true;
  if (proposed.countries && !sameSet(proposed.countries, done.countries || [])) return true;
  if (proposed.us_states && !sameSet(proposed.us_states, done.us_states || [])) return true;
  return false;
}

/**
 * Mark the campaign's matching pending cards executed, each carrying what was done.
 * Scoped to the exact entity acted on, so pausing one ad does not close every kill_ad card.
 * Best-effort: the change is already live on Meta.
 */
export async function fulfillRecommendations({ supabase, userId, campaignId, actionType, entityId, params, at }) {
  const types = fulfilledTypes(actionType, params);
  if (!types?.length || !campaignId) return;
  let query = supabase
    .from("lifecycle_actions").select("id, proposed_value, signal_data")
    .eq("user_id", userId).eq("campaign_id", campaignId).eq("status", "pending").in("action_type", types);
  if (entityId) query = query.eq("entity_id", entityId);
  const { data: rows, error } = await query;
  if (error) return console.warn("[fulfillRecommendations] read failed:", error.message);

  const done = { ...executedRecord(actionType, params), at };
  for (const row of rows || []) {
    const executed = { ...done, differs: differsFromRecommendation(row.proposed_value || {}, done) };
    const { error: upErr } = await supabase
      .from("lifecycle_actions")
      .update({ status: "executed", executed_at: at, signal_data: { ...(row.signal_data || {}), executed } })
      .eq("id", row.id).eq("user_id", userId);
    if (upErr) console.warn("[fulfillRecommendations] mark failed:", upErr.message);
  }
}
