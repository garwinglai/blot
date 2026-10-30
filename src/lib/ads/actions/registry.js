/**
 * Action registry — the single source of truth for every lever Blot can recommend.
 *
 * The analyzer (what it may surface), the guard (what it may persist + the safety
 * bounds), and the executor (how it runs on Meta + how we confirm) all read from here,
 * so a lever is defined ONCE. Keys match the `lifecycle_actions.action_type` CHECK
 * vocabulary exactly — anything not here cannot reach the DB.
 *
 * Honesty rule: `executable` reflects whether a real Meta executor is wired TODAY. A
 * lever can be in the contract (so the model knows it exists) while routing to a manual
 * path until its executor is built. We build the contract WIDE, the muscle deep on budget.
 *
 */

// Execution class — how a Next/consent resolves the lever.

export const EXEC_CLASS = {
  IN_PLACE: "execute_in_place", // edit a live entity (budget, pause)
  CREATE_NEW: "create_new",     // build a fresh entity, never reset a learned one (new ad/adset)
  COMPOSITE: "composite",       // orchestration of primitives (reallocate, consolidate)
  MANUAL_POLL: "manual_poll",   // owner acts on Meta, Blot polls to confirm (spend cap, pixel)
  INFO_CHECK: "info_check",      // owner answers in chat, Blot records it (LP, lead quality)
  IN_APP: "in_app",             // an in-Blot action (link product, edit margin)
};

// Diagnostic lens the lever serves (the analyst's method).
export const LENS = {
  MEASUREMENT: "measurement", BUDGET: "budget", AUDIENCE: "audience",
  CREATIVE: "creative", LIFECYCLE: "lifecycle", OFFER: "offer",
};

/**
 * @typedef {Object} Lever
 * @property {string}  key            action_type (matches lifecycle_actions CHECK)
 * @property {string}  label          human label
 * @property {string}  lens
 * @property {string}  level          'campaign'|'adset'|'ad'|'account'|'external'|'in_app'|'budget_owner'
 * @property {string}  execClass      one of EXEC_CLASS
 * @property {boolean} executable     is a real Meta executor wired today
 * @property {boolean} resetsLearning editing in place re-enters Meta's learning phase
 * @property {?Object} bestPractice   { maxStepPct, minIntervalHours }
 * @property {?string} budgetOwnerReq 'adset' (ABO only) | 'campaign' (CBO only) | null
 * @property {string[]} params        values confirmed live in chat before execution
 * @property {?string} executor       logical executor name (resolved in runLifecycleAction)
 * @property {?string} confirm        Meta read-back probe name (the double-check)
 * @property {boolean} v1             surfaced/handled in the current spine
 * @property {boolean} recommendable  the analyzer may surface this as a recommendation card
 * @property {boolean} advisory       guidance, not a one-click action — no approval card, Blot guides
 * @property {boolean} liveOnly       a live spend/kill move — incoherent on a non-delivering campaign
 * @property {boolean} increasesSpend raises spend — never on a campaign whose profit we can't confirm
 * @property {boolean} requiresEntity must resolve a specific ad/ad-set target before it can persist
 * @property {?{tool?: string, how: string}} chat  System-1 execution the pinned analyst runs on
 *   consent. `how` is the one-line instruction. `tool` names the single tool for one-shot levers
 *   (budget, pause); multi-step levers (creative refresh) omit it and orchestrate via `how`.
 *   Absent `chat` means "guide, don't execute" — the directive routes accordingly.
 */

/** @type {Record<string, Lever>} */
export const ACTION_REGISTRY = {
  // ── Budget (the v1 proof vertical) ──────────────────────────────────────────
  scale_budget: {
    key: "scale_budget", label: "Scale budget", lens: LENS.BUDGET, level: "budget_owner",
    execClass: EXEC_CLASS.IN_PLACE, executable: true, resetsLearning: false,
    bestPractice: { maxStepPct: 20, minIntervalHours: 48 }, budgetOwnerReq: null,
    params: ["step_pct", "new_amount_cents"], executor: "setBudget", confirm: "readBudget", v1: true,
    recommendable: true, liveOnly: true, increasesSpend: true,
    chat: { tool: "scale_budget", how: "set the budget the card decided: pass current_budget_cents from the campaign data and new_budget_cents = the card's budget, or the owner's own amount if they asked for another" },
  },
  reduce_budget: {
    key: "reduce_budget", label: "Reduce budget", lens: LENS.BUDGET, level: "budget_owner",
    execClass: EXEC_CLASS.IN_PLACE, executable: true, resetsLearning: false,
    bestPractice: { maxStepPct: 20, minIntervalHours: 48 }, budgetOwnerReq: null,
    params: ["step_pct", "new_amount_cents"], executor: "setBudget", confirm: "readBudget", v1: true,
    recommendable: true, liveOnly: true,
    chat: { tool: "scale_budget", how: "set the lower budget the card decided: pass current_budget_cents from the campaign data and new_budget_cents = the card's budget, or the owner's own amount if they asked for another" },
  },

  // ── Lifecycle / status (executable today) ───────────────────────────────────
  kill_ad: {
    key: "kill_ad", label: "Pause ad", lens: LENS.CREATIVE, level: "ad",
    execClass: EXEC_CLASS.IN_PLACE, executable: true, resetsLearning: false, bestPractice: null,
    budgetOwnerReq: null, params: [], executor: "pauseEntity", confirm: "readEntityStatus", v1: true,
    recommendable: true, liveOnly: true, requiresEntity: true,
    chat: { tool: "pause_entity", how: "pause that ad (entity_type 'ad') — pausing is reversible and keeps its data" },
  },
  kill_adset: {
    key: "kill_adset", label: "Pause ad set", lens: LENS.BUDGET, level: "adset",
    execClass: EXEC_CLASS.IN_PLACE, executable: true, resetsLearning: false, bestPractice: null,
    budgetOwnerReq: null, params: [], executor: "pauseEntity", confirm: "readEntityStatus", v1: true,
    recommendable: true, liveOnly: true, requiresEntity: true,
    chat: { tool: "pause_entity", how: "pause that ad set (entity_type 'adset') — pausing is reversible and keeps its data" },
  },
  /**
   * Turn a paused winning ad back on. The key is `creative_rotation` because the lifecycle_actions
   * CHECK already allows it: a proven creative rotated back in. Only an ad paused at the AD level,
   * in an ad set that is running, gets the card (guard), since turning on an ad inside a paused
   * ad set changes nothing.
   */
  creative_rotation: {
    key: "creative_rotation", label: "Turn a winning ad back on", lens: LENS.CREATIVE, level: "ad",
    execClass: EXEC_CLASS.IN_PLACE, executable: true, resetsLearning: false, bestPractice: null,
    budgetOwnerReq: null, params: [], executor: "resumeEntity", confirm: "readEntityStatus", v1: true,
    recommendable: true, liveOnly: true, requiresEntity: true,
    chat: { tool: "resume_entity", how: "turn that ad back on (entity_type 'ad'). Say what it did before it was paused, from its all-time numbers, and that it shares the ad set's budget with the ads running now. Its old numbers are what it did, not a promise: the same people have seen it" },
  },
  pause_campaign: {
    key: "pause_campaign", label: "Pause campaign", lens: LENS.BUDGET, level: "campaign",
    execClass: EXEC_CLASS.IN_PLACE, executable: true, resetsLearning: false, bestPractice: null,
    budgetOwnerReq: null, params: [], executor: "pauseEntity", confirm: "readEntityStatus", v1: false,
  },
  unpause_campaign: {
    key: "unpause_campaign", label: "Resume campaign", lens: LENS.BUDGET, level: "campaign",
    execClass: EXEC_CLASS.IN_PLACE, executable: true, resetsLearning: false, bestPractice: null,
    budgetOwnerReq: null, params: [], executor: "resumeEntity", confirm: "readEntityStatus", v1: false,
  },
  // "Promote the winner" is not a distinct move: in CBO/Advantage+, Meta already concentrates
  // spend on the winner, so this is just scale_budget, and duplicating the winner would reset
  // its learning. Kept as advisory documentation, not `recommendable`, so it isn't re-added.
  promote_winner: {
    key: "promote_winner", label: "Promote the winner", lens: LENS.CREATIVE, level: "ad",
    execClass: EXEC_CLASS.IN_PLACE, executable: false, resetsLearning: false, bestPractice: null,
    budgetOwnerReq: null, params: [], executor: null, confirm: null, v1: false, advisory: true,
  },

  // ── Budget reallocation (ABO only; composite of per-ad-set budget edits) ─────
  reallocate_budget: {
    key: "reallocate_budget", label: "Reallocate budget across ad sets", lens: LENS.BUDGET, level: "adset",
    execClass: EXEC_CLASS.COMPOSITE, executable: false, resetsLearning: false,
    bestPractice: { maxStepPct: 20, minIntervalHours: 48 }, budgetOwnerReq: "adset",
    params: ["moves"], executor: null, confirm: "readBudget", v1: false,
    // NOTE: no own CHECK key — emit as per-ad-set scale_budget/reduce_budget rows when built.
  },

  // ── Creative (executors deferred; route to manual until built) ───────────────
  refresh_creative: {
    key: "refresh_creative", label: "Refresh the creative", lens: LENS.CREATIVE, level: "ad",
    execClass: EXEC_CLASS.CREATE_NEW, executable: false, resetsLearning: true, bestPractice: null,
    budgetOwnerReq: null, params: ["adset_id"], executor: null, confirm: "readEntityStatus", v1: false,
    recommendable: true,
    chat: { how: "build a new ad for the ad set on this card. work out the angle WITH the owner, because testing an angle is their call: read the EVERY CREATIVE BUILT block (the full history, including ads that are paused, deleted or were never pushed) and call view_running_creative on the ads that matter first, then recommend the angle and hook YOU would run, what it deliberately contrasts with, and why the data points there (a fatiguing creative means a fresh angle off the product image; a winner means vary that winner). Never re-pitch an angle that already ran and failed. Offer an alternative or two, and ask which they want, or whether they have their own idea or a picture in mind (a reference ad they like works too), or should you pick. Then STOP. Do NOT generate in the same turn you propose the angle. On their reply, generate with generate_ad: owner_said quotes their reply, `picture` carries a picture they described in their words, and results_say is your one-line read of what the data says to try. Show the copy exactly as it comes back, and iterate with edit_image or another generate_ad until they are happy. Then lay out the finished ad in chat (primary text, headline, button, destination URL, the card's ad set, format) and ask whether to push it. ONLY on their explicit go-ahead call propose_creative with the image id (or video_asset_id for a clip the owner already has in their library), the card's ad set, the copy, and the angle and hook they settled on; its card carries the button that actually writes to Meta. If the owner wants a different ad set, do theirs. Never duplicate the campaign" },
  },
  add_creative_to_existing_adset: {
    key: "add_creative_to_existing_adset", label: "Add a new creative", lens: LENS.CREATIVE, level: "adset",
    execClass: EXEC_CLASS.CREATE_NEW, executable: false, resetsLearning: false, bestPractice: null,
    budgetOwnerReq: null, params: ["adset_id"], executor: null, confirm: "readEntityStatus", v1: false,
  },

  /**
   * A new angle in its OWN ad set: a new ad set in the live campaign, copying the audience and
   * settings of the ad set on the card (`source_adset_id`), with a fresh ad as its first.
   *
   * ⚠️ THE EXCEPTION, NOT THE DEFAULT. Consolidated ad sets learn faster (project_meta_2026_structure),
   * so new creative normally joins an ad set (refresh_creative). This is for an angle that needs a
   * fair read of its own, when the budget can carry a second ad set to about 50 results a week.
   * The analyzer prompt says so, and the card's why has to.
   *
   * The key is `test_new_angle` because the lifecycle_actions CHECK already allows it.
   */
  test_new_angle: {
    key: "test_new_angle", label: "Test a new angle in its own ad set", lens: LENS.CREATIVE, level: "adset",
    execClass: EXEC_CLASS.CREATE_NEW, executable: true, resetsLearning: false, bestPractice: null,
    budgetOwnerReq: null, params: ["source_adset_id"], executor: "addAdSetWithCreative", confirm: "readEntityStatus", v1: false,
    recommendable: true, liveOnly: true,
    chat: { how: "build the move the card decided: a new ad set with the card's audience and budget, and its first ad. Do not pick another audience or budget unless the owner asks. For the ad itself, work out the angle WITH the owner, because testing an angle is their call: read the EVERY CREATIVE BUILT block (the full history, including ads that are paused, deleted or were never pushed) and call view_running_creative on the ads that matter first, then recommend the angle and hook YOU would run, what it deliberately contrasts with, and why the data points there (a fatiguing creative means a fresh angle off the product image; a winner means vary that winner). Never re-pitch an angle that already ran and failed. Offer an alternative or two, and ask which they want, or whether they have their own idea or a picture in mind (a reference ad they like works too), or should you pick. Then STOP. Do NOT generate in the same turn you propose the angle. On their reply, generate with generate_ad: owner_said quotes their reply, `picture` carries a picture they described in their words, and results_say is your one-line read of what the data says to try. Show the copy exactly as it comes back, and iterate with edit_image or another generate_ad until they are happy. Then lay out the whole move: the new ad set's name, that it copies the audience and settings of the ad set on this card with the card's audience change if any, its daily budget from the card (or that it shares the campaign budget), and the ad (primary text, headline, button, destination URL, format). Ask whether to push it. ONLY on their explicit go-ahead call propose_creative with new_ad_set_name, new_ad_set_daily_budget and new_ad_set_age_min / new_ad_set_age_max from the card (the source ad set id and name are this card's), plus the image id, copy, and the angle and hook they settled on. If the owner wants a different budget or audience, do theirs. Never duplicate the campaign" },
  },

  // ── Audience / structure (rebuild a new ad set; editing in place resets learning) ──
  test_new_audience: {
    key: "test_new_audience", label: "Test a new audience", lens: LENS.AUDIENCE, level: "adset",
    execClass: EXEC_CLASS.CREATE_NEW, executable: false, resetsLearning: true, bestPractice: null,
    budgetOwnerReq: null, params: [], executor: null, confirm: null, v1: false,
  },
  // Advisory, not executable in place: the conversion event is immutable on a published ad set —
  // updateAdSet(promoted_object) is rejected (error 3260011) even for valid alternative events.
  // Changing it requires rebuilding the ad set. Blot may explain the switch in analysis; this
  // becomes recommendable again once a duplicate-rebuild executor exists.
  optimization_event_change: {
    key: "optimization_event_change", label: "Fix the optimization event", lens: LENS.MEASUREMENT, level: "adset",
    execClass: EXEC_CLASS.CREATE_NEW, executable: false, resetsLearning: true, bestPractice: null,
    budgetOwnerReq: null, params: ["new_conversion_event"], executor: null, confirm: null, v1: false,
    advisory: true,
  },
  // Placements (targeting.publisher_platforms / positions) are editable in place — verified live
  // (switching to Advantage+ and dropping a placement both validate OK). A placement change is a
  // Meta significant edit, so it restarts learning.
  placement_edit: {
    key: "placement_edit", label: "Adjust where ads run", lens: LENS.AUDIENCE, level: "adset",
    execClass: EXEC_CLASS.IN_PLACE, executable: true, resetsLearning: true, bestPractice: null,
    budgetOwnerReq: null, params: ["publisher_platforms"], executor: "editAdSet", confirm: "readAdSet", v1: false,
    recommendable: true, liveOnly: true, requiresEntity: true,
    chat: { tool: "edit_ad_set", how: "set the ad set's placements to the ones the card decided (or the owner's own choice if they asked for another) via targeting.publisher_platforms. This RESTARTS the ad set's learning phase" },
  },
  /**
   * Who an ad set reaches, edited in place: ages, gender and Advantage+ audience. A RARE move:
   * it restarts learning, and under Advantage+ Meta treats gender and a maximum age as hints it
   * delivers past, so those hold only with Advantage+ off (edit_ad_set refuses them otherwise).
   * Keys `audience_edit` / `geo_edit` are already in the lifecycle_actions CHECK.
   */
  audience_edit: {
    key: "audience_edit", label: "Change who the ad set reaches", lens: LENS.AUDIENCE, level: "adset",
    execClass: EXEC_CLASS.IN_PLACE, executable: true, resetsLearning: true, bestPractice: null,
    budgetOwnerReq: null, params: ["age_min", "age_max", "genders", "advantage_audience"], executor: "editAdSet", confirm: "readAdSet", v1: false,
    recommendable: true, liveOnly: true, requiresEntity: true,
    chat: { tool: "edit_ad_set", how: "change the ad set's audience to the one the card decided (or the owner's own if they asked for another) with edit 'audience'. Pass only the fields the change touches, the rest stay as they are on Meta. Gender and a maximum age only hold with Advantage+ audience off, so turning it off is part of the change, and say so. This RESTARTS the ad set's learning phase" },
  },
  // Countries or US states only. A local radius needs a street address (project_local_geo_needs_street_address),
  // which is the Setup tab's job, not a card's.
  geo_edit: {
    key: "geo_edit", label: "Change where the ad set reaches", lens: LENS.AUDIENCE, level: "adset",
    execClass: EXEC_CLASS.IN_PLACE, executable: true, resetsLearning: true, bestPractice: null,
    budgetOwnerReq: null, params: ["countries", "us_states"], executor: "editAdSet", confirm: "readAdSet", v1: false,
    recommendable: true, liveOnly: true, requiresEntity: true,
    chat: { tool: "edit_ad_set", how: "set the ad set's locations to the ones the card decided (or the owner's own if they asked for another) with edit 'geo': countries as two-letter codes, or US states as two-letter codes. The list REPLACES where it runs now. This RESTARTS the ad set's learning phase" },
  },
  bid_strategy_change: {
    key: "bid_strategy_change", label: "Change the bid strategy", lens: LENS.BUDGET, level: "adset",
    execClass: EXEC_CLASS.CREATE_NEW, executable: false, resetsLearning: true, bestPractice: null,
    budgetOwnerReq: null, params: ["bid_strategy"], executor: null, confirm: null, v1: false,
  },

  // ── Account / external (manual + poll, or info-check) ────────────────────────
  pixel_reconnect: {
    key: "pixel_reconnect", label: "Reconnect tracking", lens: LENS.MEASUREMENT, level: "account",
    execClass: EXEC_CLASS.MANUAL_POLL, executable: false, resetsLearning: false, bestPractice: null,
    budgetOwnerReq: null, params: [], executor: null, confirm: "readPixelHealth", v1: false, advisory: true,
  },
  lp_change: {
    key: "lp_change", label: "Fix the landing page", lens: LENS.OFFER, level: "external",
    execClass: EXEC_CLASS.INFO_CHECK, executable: false, resetsLearning: false, bestPractice: null,
    budgetOwnerReq: null, params: [], executor: null, confirm: null, v1: false, advisory: true,
  },
  offer_change: {
    key: "offer_change", label: "Adjust the offer", lens: LENS.OFFER, level: "external",
    execClass: EXEC_CLASS.INFO_CHECK, executable: false, resetsLearning: false, bestPractice: null,
    budgetOwnerReq: null, params: [], executor: null, confirm: null, v1: false, advisory: true,
  },
};

// Continuity sentinel — not a recommendation; written when Blot detects the owner acted
// directly on Meta (resolve step). Lives in the CHECK vocabulary for that purpose.
export const DETECTED_USER_ACTION = "detected_user_action";

/** Every key the guard may persist. */
export const VALID_ACTION_KEYS = new Set(Object.keys(ACTION_REGISTRY));
/** What the analyzer may surface in the current spine. */
export const V1_ACTION_KEYS = new Set(
  Object.values(ACTION_REGISTRY).filter((l) => l.v1).map((l) => l.key)
);

// Derived sets — the SINGLE source for the analyzer's emit gate (reason.js) and the guard's
// safety classifications (guard.js). Add a lever + its flags here and both pick it up; nothing
// downstream hardcodes action-type lists.
const keysWhere = (flag) =>
  new Set(Object.values(ACTION_REGISTRY).filter((l) => l[flag]).map((l) => l.key));

/** The recommendation vocabulary — what the analyzer may surface as a card. */
export const RECOMMENDABLE_ACTION_KEYS = keysWhere("recommendable");
/** Live spend/kill moves — incoherent on a campaign that isn't delivering. */
export const LIVE_ONLY_ACTION_KEYS = keysWhere("liveOnly");
/** Spend-up moves — never on a campaign whose profit we can't confirm. */
export const SPEND_UP_ACTION_KEYS = keysWhere("increasesSpend");
/** Moves that must resolve a specific ad/ad-set target before persisting. */
export const ENTITY_REQUIRED_ACTION_KEYS = keysWhere("requiresEntity");

export function getLever(key) {
  return ACTION_REGISTRY[key] || null;
}

/**
 * Whether a move has to name an ad set: the one its new ad joins (`adset_id`), or the one a new
 * ad set copies (`source_adset_id`). The guard resolves these to an ad set and placeCreative asks
 * Blot for one the read left out, so both kinds of creative card always say where.
 */
export function anchorsToAdSet(key) {
  const params = ACTION_REGISTRY[key]?.params || [];
  return params.includes("adset_id") || params.includes("source_adset_id");
}

export function isExecutable(key) {
  return !!ACTION_REGISTRY[key]?.executable;
}

/**
 * Resolve where a budget lever acts. CBO (Advantage+ Campaign Budget) → the campaign owns
 * allocation, so scale at the campaign and NEVER reallocate across ad sets. ABO → ad-set
 * level. `is_cbo` null means we couldn't tell — return null so the caller suppresses the move
 * rather than guessing.
 * @param {{ maturity?: { is_cbo?: ?boolean } }} facts gatherFacts() output
 * @returns {'campaign'|'adset'|null}
 */
export function resolveBudgetLevel(facts) {
  const isCbo = facts?.maturity?.is_cbo;
  if (isCbo === true) return "campaign";
  if (isCbo === false) return "adset";
  return null;
}
