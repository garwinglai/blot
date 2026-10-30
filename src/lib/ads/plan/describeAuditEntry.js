/**
 * One audit entry, in words, with the right name against it.
 *
 * ⚠️ THE HISTORY WAS CREDITING META'S CHANGES TO BLOT. Ten writers append to
 * `campaign_plans.audit_log` and almost all of them use `{ action, by, reason }`,
 * while the tab that renders them only understood an older `{ type }` shape. Every
 * unmatched entry fell through to the title "Plan event" and the actor "Blot" — so a
 * budget someone changed in Ads Manager, an ad Meta rejected, and a campaign the owner
 * paused themselves all read as Blot's doing. Attribution is the entire point of a
 * change history; getting it backwards is worse than having no tab.
 *
 * ⚠️ BOTH SHAPES ARE LIVE DATA. Plans written before the `action` shape carry `type`,
 * and their entries are still in the log. Neither can be dropped.
 *
 * Pure and export-only so it can be tested without rendering anything.
 */

/** Who did it. The third one is the reason this file exists. */
export const ACTOR_LABELS = {
  blot: "Blot",
  user: "You",
  meta: "Ads Manager",
};

// The legacy `{ type }` entries, which carry no `by` field at all.
const ACTOR_OF_TYPE = {
  timeline_reshape: "blot",
  angle_backfill_pre_push: "blot",
  user_override: "user",
  plan_regeneration: "blot",
  blot_fill: "blot",
};

// `by` as the writers spell it. "meta_webhook" is Meta telling us unprompted; "meta"
// is us noticing on a read. Both are changes that happened outside Blot, which is the
// only distinction a reader cares about.
const ACTOR_OF_BY = {
  meta: "meta",
  meta_webhook: "meta",
  user: "user",
  blot: "blot",
};

/**
 * Plain titles for the actions the writers actually use. No jargon, and no naming the
 * actor inside the title — the row already says who, and "Campaign paused in Ads
 * Manager · Ads Manager" reads like a stutter.
 */
const TITLE_OF_ACTION = {
  budget_changed_externally: "Daily budget changed",
  status_changed_externally: "Campaign status changed",
  renamed_externally: "Campaign renamed",
  campaign_paused: "Campaign paused",
  campaign_activated: "Campaign turned on",
  plan_launched: "Campaign launched on Meta",
  plan_updated: "Plan edited",
  plan_analyzed: "Analysis run",
  living_state_updated: "Plan updated from the analysis",
  version_bump: "Plan version bumped",
  ad_rejected: "Meta rejected an ad",
  pause: "Paused",
  resume: "Turned back on",
  scale: "Budget changed",
  revert: "Budget reverted",
  archive: "Archived",
  duplicate: "Duplicated",
  edit_adset: "Ad set edited",
  add_creative: "Creative added",
  add_adset_with_creative: "New ad set started",
  set_account_spend_cap: "Account spend cap changed",
};

/**
 * A `drift_detected` entry is titled by the field that moved, not by the action. One
 * title for every kind of drift would make six different changes read identically in
 * the one place someone goes to find out what changed.
 */
const TITLE_OF_DRIFT_FIELD = {
  bid_strategy: "Bid strategy changed",
  placement_mode: "Placements changed",
  audience_mode: "Advantage+ audience changed",
};

const TITLE_OF_TYPE = {
  timeline_reshape: "Timeline reshaped",
  angle_backfill_pre_push: "Angles and hooks frozen before push",
  plan_regeneration: "Plan regenerated",
  user_override: "Overridden by you",
  blot_fill: "Draft filled by Blot",
};

/** A drift field with no title of its own still reads as a change, not as "Undefined". */
function driftTitle(field) {
  const name = humanize(field);
  return name ? `${name} changed` : null;
}

/** Turn a snake_case action nobody wrote a title for into something readable. */
function humanize(token) {
  // Guard the absent case, or an entry with no action at all is titled "Undefined".
  if (!token || typeof token !== "string") return null;
  const words = token.replace(/[_-]+/g, " ").trim();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : null;
}

/** Which of the three names goes on this row. */
export function auditActor(entry) {
  return ACTOR_OF_BY[entry?.by] || ACTOR_OF_TYPE[entry?.type] || "blot";
}

/**
 * Log entries that are bookkeeping, not events: a `drift_baseline` is Blot noting what Ads Manager
 * showed (a first sighting, or the result of Blot's own change) so the next read has a before.
 * Listing it would read as a change nobody made.
 */
export const isHistoryEntry = (entry) => entry?.action !== "drift_baseline";

/**
 * @param {object} entry - one `campaign_plans.audit_log` row
 * @returns {{ actor: "blot"|"user"|"meta", actorLabel: string, title: string, note: string|null }}
 */
export function describeAuditEntry(entry) {
  const e = entry || {};
  const actor = auditActor(e);

  let title =
    (e.action === "drift_detected" && (TITLE_OF_DRIFT_FIELD[e.field] || driftTitle(e.field)))
    || TITLE_OF_ACTION[e.action]
    || TITLE_OF_TYPE[e.type]
    || e.title
    || humanize(e.action)
    || humanize(e.type)
    || "Plan event";

  // A few entries name an ad set or an ad rather than the campaign. Saying which one
  // is the difference between a usable history and a list of identical rows.
  if (e.entity_type === "adset") title = `${title} (ad set)`;
  else if (e.entity_type === "ad") title = `${title} (ad)`;

  const note = e.reason || e.note || subtitleFor(e) || null;
  return { actor, actorLabel: ACTOR_LABELS[actor], title, note };
}

/** Details worth a second line when the writer left no reason of its own. */
function subtitleFor(e) {
  if (e.type === "timeline_reshape" && e.superseded_count) {
    return `${e.superseded_count} future checkpoint(s) superseded.`;
  }
  if (e.type === "angle_backfill_pre_push" && e.frozen_count) {
    return `${e.frozen_count} entries.`;
  }
  return null;
}
