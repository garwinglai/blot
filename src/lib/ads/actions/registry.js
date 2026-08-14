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
 * See BLOT-ANALYSIS-CONTINUITY-PLAN.md.
 */

// Execution class — how a Next/consent resolves the lever.
import { VIDEO_ADS_ENABLED } from "@/lib/ads/creative/videoAdsEnabled";

// The refresh recommendation is the third place a video can enter a campaign:
// an analysis says the creative is fatiguing and Blot proposes what to run next.
// Video is coming soon and off in production (videoAdsEnabled.js), so the format ask
// and the reel tool drop out of the instruction entirely rather than being
// argued against — offering a format that cannot be built is worse than silence.
const REFRESH_FORMAT_ASK = VIDEO_ADS_ENABLED
  ? "then ask IMAGE OR VIDEO if they have not said — a fatiguing still is often fatiguing as a FORMAT, and Meta's own split tests put 9:16 video with sound ahead of stills; say which you would run and why, from what this product has already tested. "
  : "";
const REFRESH_VIDEO_TOOL = VIDEO_ADS_ENABLED
  ? " For a VIDEO, call generate_reel instead — it drafts the shot for them to read, then renders it on their go-ahead, and the ad's words are burned on afterwards rather than asked of the model."
  : "";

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
    chat: { tool: "scale_budget", how: "set a HIGHER daily or lifetime budget — pass current_budget_cents from the campaign data plus the new higher amount" },
  },
  reduce_budget: {
    key: "reduce_budget", label: "Reduce budget", lens: LENS.BUDGET, level: "budget_owner",
    execClass: EXEC_CLASS.IN_PLACE, executable: true, resetsLearning: false,
    bestPractice: { maxStepPct: 20, minIntervalHours: 48 }, budgetOwnerReq: null,
    params: ["step_pct", "new_amount_cents"], executor: "setBudget", confirm: "readBudget", v1: true,
    recommendable: true, liveOnly: true,
    chat: { tool: "scale_budget", how: "set a LOWER daily or lifetime budget — pass current_budget_cents from the campaign data plus the new lower amount" },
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
  // FOLDED OUT of the recommendation vocabulary (2026-06-26). "Promote the winner" is not a
  // distinct move: in CBO/Advantage+ Meta already concentrates spend on the winner, so it IS just
  // scale_budget — and duplicating the winner would reset its learning. The insight now rides as a
  // scale_budget card titled around the winner. Kept here as advisory documentation so it isn't
  // re-added; NOT `recommendable`, so reason + guard no longer surface it. See BLOT-ACTION-TAXONOMY.md.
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
    chat: { how: "recommend the creative direction like an analyst who has SEEN the current ads — read the EVERY CREATIVE BUILT block (the full history, including ads that are paused, deleted or were never pushed) and call view_running_creative on the ads that matter first, then lead with the angle and hook YOU would run, what it deliberately contrasts with, and why the data points there (a fatiguing creative means a fresh angle off the product image; a winner means vary that winner). Never re-pitch an angle that already ran and failed. Offer an alternative or two, and STOP — wait for the owner to pick a direction or adjust it. Do NOT generate in the same turn you propose the angle. Once they okay the direction, ask what to build it from (a photo, a reference or competitor ad, an existing creative, or you generate it) before generating — " + REFRESH_FORMAT_ASK + "For an image, generate with generate_ad, passing `avoid` — one line per creative already tested, described as a SHOT ('product on white, headline in a top bar') — or the art director designs blind and can hand back a variation of the ad you are replacing. Write the copy, and iterate with edit_image until they are happy. Then lay out the finished ad in chat — primary text, headline, button, destination URL, ad set, format — and ask whether to push it." + REFRESH_VIDEO_TOOL + " ONLY on their explicit go-ahead call propose_creative with the image id (or video_asset_id for a clip, which accepts one you just generated here), the recommended ad set, the copy, and the angle + hook (those get recorded so a later analysis can judge the idea); its card carries the button that actually writes to Meta. Never duplicate the campaign" },
  },
  add_creative_to_existing_adset: {
    key: "add_creative_to_existing_adset", label: "Add a new creative", lens: LENS.CREATIVE, level: "adset",
    execClass: EXEC_CLASS.CREATE_NEW, executable: false, resetsLearning: false, bestPractice: null,
    budgetOwnerReq: null, params: ["adset_id"], executor: null, confirm: "readEntityStatus", v1: false,
  },

  // ── Audience / structure (rebuild a new ad set; editing in place resets learning) ──
  test_new_audience: {
    key: "test_new_audience", label: "Test a new audience", lens: LENS.AUDIENCE, level: "adset",
    execClass: EXEC_CLASS.CREATE_NEW, executable: false, resetsLearning: true, bestPractice: null,
    budgetOwnerReq: null, params: [], executor: null, confirm: null, v1: false,
  },
  // ADVISORY (not executable in place). Live Meta testing (2026-06-26) proved the conversion event is
  // IMMUTABLE on a published ad set — updateAdSet(promoted_object) is rejected [3260011] even for valid
  // alternative events. Changing it requires REBUILDING the ad set. Blot may explain the switch in
  // analysis; it becomes recommendable again once a duplicate-rebuild executor exists.
  optimization_event_change: {
    key: "optimization_event_change", label: "Fix the optimization event", lens: LENS.MEASUREMENT, level: "adset",
    execClass: EXEC_CLASS.CREATE_NEW, executable: false, resetsLearning: true, bestPractice: null,
    budgetOwnerReq: null, params: ["new_conversion_event"], executor: null, confirm: null, v1: false,
    advisory: true,
  },
  // First edit_ad_set lever (the proof). Placements (targeting.publisher_platforms / positions) ARE
  // editable in place — verified live (switch to Advantage+ and drop-a-placement both validate OK).
  // A placement change is a Meta significant edit, so it restarts learning.
  placement_edit: {
    key: "placement_edit", label: "Adjust where ads run", lens: LENS.AUDIENCE, level: "adset",
    execClass: EXEC_CLASS.IN_PLACE, executable: true, resetsLearning: true, bestPractice: null,
    budgetOwnerReq: null, params: ["publisher_platforms"], executor: "editAdSet", confirm: "readAdSet", v1: false,
    recommendable: true, liveOnly: true, requiresEntity: true,
    chat: { tool: "edit_ad_set", how: "change the ad set's placements (targeting.publisher_platforms / positions) — e.g. switch to Advantage+ (all placements) when manual restrictions are limiting delivery, or drop a placement that's wasting spend in the breakdown. This RESTARTS the ad set's learning phase" },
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
