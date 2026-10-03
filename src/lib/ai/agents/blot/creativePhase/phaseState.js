/**
 * phase_state — reserved key on creative_cohort_drafts.locked_state.
 *
 * locked_state today carries per-ad lock booleans, keyed by ad_index
 * (string or number). We reserve the top-level "phase_state" key (not a
 * numeric ad_index, never a valid lock key) for the creative-phase state
 * machine. Helpers below read/write only that slot, never touch other keys.
 *
 * Status machine:
 *   discussing         → Blot is iterating on material + angles with user
 *   building           → angles locked, boxes seeded; the curate gear fills
 *                        them one creative at a time ("Use this creative")
 *   awaiting_approval  → legacy, no longer transitioned through
 *   generating         → batch generation in progress (the generate-all gear)
 *   ready_for_edit     → all ads generated, user edits in form
 *   approved           → final approve-creatives gate passed
 *
 * Hard gaps (within status='discussing') gate Blot's progression through
 * the three-phase flow:
 *
 *   PHASE 1 — counts_confirmed gap:
 *     Blot verifies the plan's intended ad+angle counts ONCE in plain prose.
 *     User confirms or changes. Tool `confirm_counts(ad_count, angle_count)`
 *     closes this gap and writes phase_state.confirmed_counts.
 *
 *   PHASE 2 — angles_confirmed gap:
 *     Blot proposes specific angles (multi-turn iteration via
 *     propose_creative_plan + revise_creative_plan_structure). When the user
 *     agrees verbally, confirm_creative_plan closes this gap AND kicks off
 *     generation (no intermediate approval card).
 *
 *   PHASE 3 — generation runs server-side; runBatch announces completion.
 *
 * confirmed_counts captures what the user actually picked (which may differ
 * from the plan's defaults if they bumped numbers up/down). Downstream tools
 * read this as ground truth, not the plan's reconciliation.
 *
 * reconciliation captures the plan-derived defaults (intended ad/angle
 * counts) computed once at phase entry. Asset counts are intentionally NOT
 * pulled here — they're pulled per-turn by loadCreativePhaseContext when
 * the surrounding state actually needs them (phase 2+). Phase 1 must not
 * mention assets at all.
 */

export const PHASE_STATE_KEY = "phase_state";

export const PHASE_STATUSES = {
  DISCUSSING: "discussing",
  BUILDING: "building",
  AWAITING_APPROVAL: "awaiting_approval",
  GENERATING: "generating",
  READY_FOR_EDIT: "ready_for_edit",
  APPROVED: "approved",
};

export const HARD_GAP_IDS = {
  COUNTS_CONFIRMED: "counts_confirmed",
  ANGLES_CONFIRMED: "angles_confirmed",
  // The owner has approved the PICTURE for every ad, not just the argument
  // (issue #8). Agreeing the angle used to be the last gate before Blot wrote a
  // ~200-word image prompt alone and spent credits on it.
  SCENES_CONFIRMED: "scenes_confirmed",
};

const ALL_STATUSES = new Set(Object.values(PHASE_STATUSES));
const ALL_GAP_IDS = new Set(Object.values(HARD_GAP_IDS));

export function getPhaseState(lockedState) {
  if (!lockedState || typeof lockedState !== "object") return defaultPhaseState();
  const ps = lockedState[PHASE_STATE_KEY];
  if (!ps || typeof ps !== "object") return defaultPhaseState();
  return {
    status: ALL_STATUSES.has(ps.status) ? ps.status : PHASE_STATUSES.DISCUSSING,
    hard_gaps: normalizeHardGaps(ps.hard_gaps),
    reconciliation: ps.reconciliation && typeof ps.reconciliation === "object" ? ps.reconciliation : null,
    confirmed_counts: normalizeConfirmedCounts(ps.confirmed_counts),
    proposed_plan: ps.proposed_plan || null,
    generation_progress: ps.generation_progress || null,
    // Set by the cancel route when the owner hits Stop on the generating card.
    // The fan-out build reads it between boxes and bails, which is the only way
    // to stop it — the build runs detached from any request, so there is no
    // signal to abort. MUST be listed here: setPhaseState rebuilds the slot from
    // getPhaseState, so a key this function doesn't return is erased by the very
    // next patch (the build's own progress write would clear the stop).
    canceled_at: typeof ps.canceled_at === "string" ? ps.canceled_at : null,
    // Who currently owns building this cohort, and how many runs in a row have
    // finished having built nothing. See generationLease.js — these are what
    // make a build recoverable instead of silently abandoned. Same erasure rule
    // as canceled_at: absent here means wiped by the next patch.
    generation_lease: ps.generation_lease && typeof ps.generation_lease === "object"
      ? ps.generation_lease
      : null,
    barren_attempts: Number.isInteger(ps.barren_attempts) ? ps.barren_attempts : 0,
    // The user's own words for a look to carry across the cohort, parked here by
    // the tool that starts the build so the run that picks it up (possibly a
    // later one, possibly the cron) briefs the same way the first one would.
    generation_style_note: typeof ps.generation_style_note === "string"
      ? ps.generation_style_note
      : null,
    // The ads this build is for, when it is not the whole cohort: an idea picked for one added ad
    // builds that ad only, not every other open box. Null builds them all. Same erasure rule.
    generation_only_ad_indexes: Array.isArray(ps.generation_only_ad_indexes) ? ps.generation_only_ad_indexes.filter(Number.isInteger) : null,
    approved_plan_hash: ps.approved_plan_hash || null,
    last_active_ad_index: typeof ps.last_active_ad_index === "number" ? ps.last_active_ad_index : 0,
    // Vision catalog of the user's shared images, keyed by asset_id. Cached
    // here (migration-free JSONB) so each image is described by the vision
    // pass once per creative phase. See describeProvidedImages.js.
    provided_images: Array.isArray(ps.provided_images) ? ps.provided_images : [],
    // The brief the last redraw of an ad actually ran on. A second redraw of the
    // same ad on the same brief is the one outcome guaranteed to be wrong — the
    // first one is what they're rejecting — so this is what lets the tool refuse
    // it and ask instead. See repeatRedraw.js. Same erasure rule as canceled_at.
    last_redraw: ps.last_redraw && typeof ps.last_redraw === "object" ? ps.last_redraw : null,
  };
}

function normalizeConfirmedCounts(input) {
  if (!input || typeof input !== "object") return null;
  const ad = Number(input.ad_count);
  const angle = Number(input.angle_count);
  if (!Number.isFinite(ad) || ad <= 0) return null;
  if (!Number.isFinite(angle) || angle <= 0) return null;
  return { ad_count: Math.floor(ad), angle_count: Math.floor(angle) };
}

/**
 * True when the creative phase has actually been initialized on this cohort
 * draft — i.e. creativePhaseStart wrote a phase_state object into locked_state.
 * getPhaseState() can't answer this (it defaults a status when the key is
 * absent), so this checks raw key presence. The wizard collapse uses it as the
 * "is this draft in the creative editor?" signal in place of plan.status,
 * which now stays "draft" until push.
 */
export function hasStartedCreativePhase(lockedState) {
  return !!(
    lockedState &&
    typeof lockedState === "object" &&
    lockedState[PHASE_STATE_KEY] &&
    typeof lockedState[PHASE_STATE_KEY] === "object"
  );
}

export function setPhaseState(lockedState, patch) {
  const base = lockedState && typeof lockedState === "object" ? { ...lockedState } : {};
  const current = getPhaseState(base);
  base[PHASE_STATE_KEY] = { ...current, ...patch };
  return base;
}

export function defaultPhaseState() {
  return {
    status: PHASE_STATUSES.DISCUSSING,
    hard_gaps: defaultHardGaps(),
    reconciliation: null,
    confirmed_counts: null,
    proposed_plan: null,
    generation_progress: null,
    canceled_at: null,
    generation_lease: null,
    barren_attempts: 0,
    generation_style_note: null,
    generation_only_ad_indexes: null,
    approved_plan_hash: null,
    last_active_ad_index: 0,
    last_redraw: null,
  };
}

export function defaultHardGaps() {
  return [
    { id: HARD_GAP_IDS.COUNTS_CONFIRMED, status: "open", closed_at: null },
    { id: HARD_GAP_IDS.ANGLES_CONFIRMED, status: "open", closed_at: null },
    { id: HARD_GAP_IDS.SCENES_CONFIRMED, status: "open", closed_at: null },
  ];
}

function normalizeHardGaps(input) {
  if (!Array.isArray(input) || input.length === 0) return defaultHardGaps();
  const byId = new Map(
    input
      .filter((g) => g && typeof g === "object" && ALL_GAP_IDS.has(g.id))
      .map((g) => [g.id, {
        id: g.id,
        status: g.status === "closed" ? "closed" : "open",
        closed_at: g.closed_at || null,
      }]),
  );
  return defaultHardGaps().map((seed) => byId.get(seed.id) || seed);
}

/**
 * Return a new hard_gaps array with the given gap id flipped to closed
 * (idempotent — already-closed gaps are returned unchanged). Stamps
 * closed_at when transitioning.
 */
export function closeHardGap(hardGaps, gapId) {
  const list = normalizeHardGaps(hardGaps);
  return list.map((g) => {
    if (g.id !== gapId) return g;
    if (g.status === "closed") return g;
    return { ...g, status: "closed", closed_at: new Date().toISOString() };
  });
}

export function isHardGapOpen(hardGaps, gapId) {
  const gap = normalizeHardGaps(hardGaps).find((g) => g.id === gapId);
  return !gap || gap.status !== "closed";
}

export function openHardGaps(hardGaps) {
  return normalizeHardGaps(hardGaps).filter((g) => g.status !== "closed");
}

/**
 * Hash plan_data deterministically so we can detect drift after a user
 * approves the creative structure and then edits the plan. Same content =
 * same hash. Used by the approval gate + the UI staleness warning.
 */
export function hashPlanData(planData) {
  const stable = JSON.stringify(planData, Object.keys(planData || {}).sort());
  let h = 0;
  for (let i = 0; i < stable.length; i++) {
    h = ((h << 5) - h) + stable.charCodeAt(i);
    h |= 0;
  }
  return String(h);
}
