/**
 * Which start/stop action a campaign offers, from its status, and the words for
 * confirming it.
 *
 * The control is a switch, so `title` is the switch's accessible label as
 * well as the confirmation's heading, which is why it names the campaign
 * rather than just the verb.
 *
 * ⚠️ Do not name this file campaignStatusActions.js. macOS's filesystem is
 * case-insensitive, and a name differing from CampaignStatusActions.jsx only
 * by case resolves to the same module, breaking both imports.
 *
 * Pure, and shared by the plan header and the campaign footer so the two
 * surfaces cannot disagree about whether a campaign can be started.
 *
 * ⚠️ Three states, not two. "Pushed but never started" and "ran and stopped"
 * both mean not-delivering, but "Go live" on a campaign with spend behind it
 * is wrong, and the first start also has to activate ad sets and ads (push
 * creates them all paused), which a resume must not do.
 */

export const CAMPAIGN_ACTIONS = {
  go_live: {
    key: "go_live",
    title: "Go live",
    // Money starts moving. Say so in the words the owner will recognise from
    // their own plan, not in platform language.
    body: "Your campaign, ad sets and ads all switch on and Meta starts delivering. Spending begins as soon as it does.",
    confirm: "Go live",
  },
  resume: {
    key: "resume",
    // Names what it acts on. The control sits above a page of per-ad-set and
    // per-ad switches, so a bare "Resume" could mean any row on the screen. The
    // title is the switch's accessible label as well as the modal's heading.
    title: "Resume campaign",
    body: "Meta starts delivering this campaign again and spending resumes. Ads you paused individually stay paused.",
    confirm: "Resume campaign",
  },
  pause: {
    key: "pause",
    // Named the same way as Resume, and for the same reason.
    title: "Pause campaign",
    body: "Meta stops delivering and spending stops. Nothing is deleted, and you can resume whenever you want.",
    confirm: "Pause campaign",
  },
};

/**
 * Which state the start/stop switch is in, which is not the same question as
 * what the status dot shows.
 *
 * ⚠️ The dot reports delivery, the switch reports intent. Keying the switch on
 * delivery status breaks it two ways:
 *
 *   1. A just-activated campaign reads PENDING_REVIEW or IN_PROCESS on Meta,
 *      which maps to "Draft" for display, a state with no action — removing
 *      the pause control for the whole review window.
 *   2. An ACTIVE campaign with paused ad sets reads CAMPAIGN_PAUSED or
 *      ADSET_PAUSED, which maps to "Paused" — offering Resume on a campaign
 *      that is already running.
 *
 * `configured_status` is the switch itself: what the owner set, unaffected by
 * review queues and by whatever the children are doing. The DB-row shape (the
 * plan brief, which has no Meta fields yet) falls through to its own
 * lowercase status.
 *
 * @param {object} campaign — Meta-derived (configuredStatus) or the DB row.
 * @param {string|null} wentLiveAt — the tiebreaker between "never started" and
 *   "ran and stopped". Both are switched off; they are not the same sentence.
 */
export function controlKeyFor(campaign, wentLiveAt) {
  if (!campaign) return "";
  const configured = campaign.configuredStatus;
  if (configured === "ACTIVE") return "live";
  if (configured === "PAUSED") return wentLiveAt ? "paused" : "in_meta_drafts";
  // Archived or deleted: removed, not stopped. Nothing here can restart it.
  if (configured) return "";

  const s = (campaign.status || "").toLowerCase();
  if (s === "active") return "live";
  if (s === "paused") return wentLiveAt ? "paused" : "in_meta_drafts";
  return s || "draft";
}

/**
 * @param {string} statusKey — from controlKeyFor: in_meta_drafts | paused |
 *   live | idle | draft | planning…
 * @returns {Array<object>} the actions to offer, in the order they should read.
 */
export function actionsForStatus(statusKey) {
  if (statusKey === "in_meta_drafts") return [CAMPAIGN_ACTIONS.go_live];
  if (statusKey === "paused") return [CAMPAIGN_ACTIONS.resume];
  // `idle` is live-but-not-spending: it is running, so the useful action is to
  // stop it, same as `live`.
  if (statusKey === "live" || statusKey === "idle") return [CAMPAIGN_ACTIONS.pause];
  // Anything else has nothing on Meta to start or stop.
  return [];
}
