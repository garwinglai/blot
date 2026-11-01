/**
 * [RIGHT NOW]: what is on the owner's screen and what is in progress in this chat, as facts beside
 * their message (step 7, 2026-11-01). Pure.
 *
 * ⚠️ INFORMATION, NOT A SWITCH. Code used to read the screen and pick which instructions Blot got; now
 * every instruction is always there ([THE WORK]) and this says what is true, so Blot can tell a panel
 * the owner is looking at from a change of task. Facts only, never commands: a command here would
 * outrank the owner's own words, which is the mistake this replaces.
 */

const PANELS = {
  campaigns: "the campaigns panel",
  plan: "the campaign page",
  products: "their product catalog",
  assets: "their asset library",
  brandkit: "their brand kit",
  landing: "a landing page check",
  canvas: "the image canvas",
  settings: "settings",
};

/**
 * @param {Object} s
 * @param {string} s.today — the TODAY line (buildTodayLine)
 * @param {string|null} s.panel — the open panel's key
 * @param {"launched"|"reference"|null} s.campaignInView — a launched or imported campaign's data is in
 *   front of Blot, or one is open beside a campaign being set up, for reference
 * @param {boolean} s.pinned — this chat is about one campaign
 * @param {{ manual: boolean }|null} s.draft — an unlaunched plan in this chat
 * @param {boolean} s.launchedPlan — this chat's plan is launched
 * @param {number|null} s.adOpen — the ad open in the editor (0-based)
 * @param {boolean} s.building — a campaign being set up in this chat
 * @param {string|null} s.product — the product in focus
 */
export function renderStateBlock({ today, panel = null, campaignInView = null, pinned = false, draft = null, launchedPlan = false, adOpen = null, building = false, product = null } = {}) {
  const screen = [
    panel ? `${PANELS[panel] || `the ${panel} panel`} is open` : "no panel is open",
    campaignInView === "launched" ? "a launched campaign's numbers and Blot's report on it are below" : null,
    campaignInView === "reference" ? "a campaign is open beside the chat for reference, its details below; it is not the one being set up" : null,
    adOpen != null ? `Ad ${adOpen + 1} of the draft is open in the editor` : null,
  ].filter(Boolean);
  const progress = [
    pinned ? "this chat is about one campaign" : null,
    building ? "a campaign is being set up ([CAMPAIGN SETUP] below says what is settled)" : null,
    draft ? `a campaign draft, not launched${draft.manual ? ", which the owner is filling in by hand" : ""} (its CURRENT PLAN STRUCTURE is below)` : null,
    launchedPlan ? "this chat's campaign is launched (its CURRENT PLAN STRUCTURE is the plan it launched on)" : null,
  ].filter(Boolean);
  return [
    "[RIGHT NOW]",
    `- ${today.replace(/^\[?TODAY\]?:?\s*/i, "Today: ")}`,
    `- On screen: ${screen.join("; ")}.`,
    `- In progress in this chat: ${progress.length ? progress.join("; ") : "nothing yet"}.`,
    product ? `- Product in focus: ${product}.` : null,
  ].filter(Boolean).join("\n");
}
