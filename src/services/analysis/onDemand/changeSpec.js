/**
 * The analysis's exact change for one move, kept to the parts that apply to its action_type.
 * Stored as the card's `proposed_value`: what the card shows, what chat carries out, and what
 * the execute route compares the owner's actual change against.
 *
 * A new ad's angle is never on the card: the owner picks it with Blot in chat (owner's call,
 * 2026-10-28), so a creative card holds where the ad goes and, for a new ad set, who it reaches.
 *
 * Code only tidies here (units, the fields a move can use, Meta's platform names). The values
 * are the model's. A value that cannot apply (a negative budget, an unknown platform) is left
 * out rather than guessed, and chat settles it with the owner.
 */

// The platforms edit_ad_set can set (its enum), so a card never asks for one chat cannot apply.
const PLATFORMS = new Set(["facebook", "instagram", "audience_network", "messenger"]);
const BUDGET_MOVES = new Set(["scale_budget", "reduce_budget", "test_new_angle"]);

const AUDIENCE_MOVES = new Set(["test_new_angle", "audience_edit"]);
const GENDERS = new Set(["all_genders", "men", "women"]);

const text = (v) => (typeof v === "string" ? v.trim() : "");
const age = (v) => (Number.isFinite(v) && v >= 13 && v <= 65 ? Math.round(v) : null);

/**
 * A location move's places, as edit_ad_set takes them: every entry a country ("US") or every
 * entry a US state ("US-CA"). Meta's location picker takes one kind per edit, so a mixed list is
 * left out for chat to settle with the owner rather than half-applied.
 */
export function locationsSpec(list) {
  const codes = [...new Set((Array.isArray(list) ? list : []).map((l) => text(l).toUpperCase()).filter(Boolean))];
  if (!codes.length) return {};
  if (codes.every((c) => /^[A-Z]{2}$/.test(c))) return { countries: codes };
  if (codes.every((c) => /^US-[A-Z]{2}$/.test(c))) return { us_states: codes.map((c) => c.slice(3)) };
  return {};
}

/**
 * @param {object} r      one recommendation from the read
 * @param {(s: string) => string} named  swaps refs for names in owner-facing text
 * @returns {object} proposed_value
 */
export function changeSpec(r, named = (s) => s) {
  const c = r.change || {};
  const out = {};
  const summary = named(text(c.summary));
  if (summary) out.summary = summary;

  if (BUDGET_MOVES.has(r.action_type) && Number.isFinite(c.budget) && c.budget > 0) {
    out.budget_cents = Math.round(c.budget * 100);
  }
  if (AUDIENCE_MOVES.has(r.action_type)) {
    if (r.action_type === "test_new_angle" && text(c.audience)) out.audience = named(text(c.audience));
    const min = age(c.age_min);
    const max = age(c.age_max);
    if (min) out.age_min = min;
    if (max && (!min || max >= min)) out.age_max = max;
  }
  const targets = (Array.isArray(c.targets) ? c.targets : []).map((t) => text(t).toLowerCase()).filter(Boolean);
  if (r.action_type === "audience_edit") {
    if (targets.includes("advantage_on") !== targets.includes("advantage_off")) out.advantage_audience = targets.includes("advantage_on");
    const g = targets.filter((t) => GENDERS.has(t));
    if (g.length === 1) out.genders = g[0] === "all_genders" ? "all" : g[0];
  }
  if (r.action_type === "geo_edit") Object.assign(out, locationsSpec(c.targets));
  if (r.action_type === "placement_edit") {
    const platforms = [...new Set(targets.filter((p) => PLATFORMS.has(p)))];
    if (platforms.length) out.publisher_platforms = platforms;
  }
  return out;
}
