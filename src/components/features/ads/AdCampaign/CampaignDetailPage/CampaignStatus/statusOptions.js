/**
 * Which start/stop actions a campaign offers, from its status.
 *
 * ⚠️ DO NOT RENAME THIS BACK TO campaignStatusActions.js. It sat beside
 * CampaignStatusActions.jsx, differing only in one letter's case, and macOS's
 * filesystem is case-insensitive — so the bundler resolved the two to one
 * module and the component imported this file's (absent) default export. The
 * page died with "Element type is invalid" pointing at a component whose export
 * was perfectly fine.
 *
 * Pure, and shared by the plan header and the campaign footer so the two
 * surfaces cannot disagree about whether a campaign can be started.
 *
 * ⚠️ THREE STATES, NOT TWO. "Pushed but never started" and "ran and stopped"
 * both mean not-delivering, and both need a button — but they are not the same
 * sentence. "Go live" on a campaign with spend behind it is wrong, and the
 * first start also has to activate ad sets and ads (push creates them all
 * paused), which a resume must NOT do. Different words, different endpoint.
 */

export const CAMPAIGN_ACTIONS = {
  go_live: {
    key: "go_live",
    label: "Go live",
    busyLabel: "Going live…",
    title: "Go live",
    // Money starts moving. Say so in the words the owner will recognise from
    // their own plan, not in platform language.
    body: "Your campaign, ad sets and ads all switch on and Meta starts delivering. Spending begins as soon as it does.",
    confirm: "Go live",
    variant: "primary",
  },
  resume: {
    key: "resume",
    // Names what it acts on. The bar sits under a page of metrics and per-ad
    // tables, where a bare "Resume" could plausibly mean any row on the screen.
    label: "Resume campaign",
    busyLabel: "Resuming…",
    title: "Resume campaign",
    body: "Meta starts delivering this campaign again and spending resumes. Ads you paused individually stay paused.",
    confirm: "Resume campaign",
    variant: "primary",
  },
  pause: {
    key: "pause",
    label: "Pause",
    busyLabel: "Pausing…",
    title: "Pause campaign",
    body: "Meta stops delivering and spending stops. Nothing is deleted, and you can resume whenever you want.",
    confirm: "Pause campaign",
    variant: "secondary",
  },
};

/**
 * @param {string} statusKey — from CampaignHeader's statusKey: in_meta_drafts |
 *   paused | live | idle | draft | planning…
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
