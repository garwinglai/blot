/**
 * Single source of truth for customer-list audience state classification
 * and capability gates.
 *
 * Four callers consume this:
 *   - IntakeCustomerListCard (UI: which rows are selectable, what badge to show)
 *   - refreshMatchStatus helper (server: post-Meta-poll state for the strategist)
 *   - sync-audience-matching cron (server: detect matching → ready flips)
 *   - systemPrompt buildAudienceUsageBlock (LLM: ready/matching/too_small branch)
 *
 * Keeping the classifier centralized prevents the UI and LLM from disagreeing
 * about whether an audience is "ready" — a past bug source.
 *
 * Primary signals (added 2026-05): Meta's own delivery_status and
 * operation_status codes, persisted on customer_lists. These are
 * authoritative — Meta itself decides whether the audience can deliver,
 * which solves the privacy-floor problem (match_count alone can't
 * distinguish "30 matched" from "999 matched", but delivery_status can).
 *
 * State definitions:
 *   "ready"       — Meta finished matching AND audience is deliverable.
 *   "matching"    — Meta still processing; no final result yet.
 *   "too_small"   — Meta finished but audience is too small to deliver.
 *   "tos_pending" — Upload hasn't been pushed to Meta yet (user hasn't accepted Custom Audience TOS).
 *   "failed"      — Push to Meta failed (will retry or user must re-upload).
 *   "unknown"     — Defensive fallback for malformed rows.
 *
 * Fallback path: rows uploaded before the migration have null delivery_status
 * / operation_status. For those, we fall back to the legacy match_count
 * threshold so existing behavior is preserved until the cron sweeps and
 * fills in the authoritative fields.
 */

// Meta's minimum audience size for delivery. Used as the legacy-fallback gate
// when delivery_status isn't available yet (existing rows pre-migration).
// Source: Meta Custom Audiences docs (audience minimum for delivery).
export const MIN_MATCH_USABLE = 100;

// Minimum confirmed match count to use the audience itself as a retention
// target. Below this Meta won't reliably deliver; above this we have enough
// scale that the privacy-floor disclosure has lifted (Meta returns real count).
export const META_MIN_AUDIENCE_FOR_RETENTION = 1000;

// Meta operation_status.code values.
// 441 = still finding people who fit the audience criteria (in progress).
// 200 = normal/done.
const OP_MATCHING = 441;
const OP_DONE = 200;

// Meta delivery_status.code values.
// 200 = audience is active and ready to deliver.
// 300 = audience smaller than it should be — not deliverable.
// 400+ = policy violation or other error.
const DELIVERY_READY = 200;
const DELIVERY_TOO_SMALL = 300;

/**
 * Classify a customer_lists row into one of the lifecycle states.
 *
 * @param {Object} list - customer_lists row. Required fields: status. Optional:
 *   meta_match_count, meta_delivery_status, meta_operation_status,
 *   meta_match_count_is_floor, past_customers_audience_id.
 * @returns {"ready"|"matching"|"too_small"|"tos_pending"|"failed"|"unknown"}
 */
export function classifyAudienceState(list) {
  if (!list) return "unknown";
  if (list.status === "pending_meta") return "tos_pending";
  if (list.status === "failed") return "failed";
  if (list.status === "uploading") return "matching";

  if (list.status !== "uploaded") return "unknown";

  // Primary path: Meta's authoritative signals.
  const op = list.meta_operation_status;
  const delivery = list.meta_delivery_status;
  if (op === OP_MATCHING) return "matching";
  if (op === OP_DONE) {
    if (delivery === DELIVERY_READY) {
      return list.past_customers_audience_id ? "ready" : "unknown";
    }
    if (delivery === DELIVERY_TOO_SMALL) return "too_small";
    if (delivery != null && delivery >= 400) return "failed";
    // operation done but delivery_status missing — defensive fall-through
    // to legacy gate below.
  }

  // Fallback path: legacy rows where the cron hasn't filled in the new fields
  // yet. Use the old match_count threshold so behavior is preserved.
  if (op == null) {
    if (list.meta_match_count == null) return "matching";
    if (list.meta_match_count < MIN_MATCH_USABLE) return "too_small";
    if (list.past_customers_audience_id) return "ready";
  }

  return "unknown";
}

/**
 * Server-only variant for callers that have specific fields but not a full
 * row (systemPrompt, refreshMatchStatus, currentState). Accepts an options
 * bag and constructs the row shape internally.
 *
 * @param {Object} opts
 * @param {string} opts.status
 * @param {number|null} [opts.matchCount]
 * @param {number|null} [opts.deliveryStatus]
 * @param {number|null} [opts.operationStatus]
 * @param {boolean} [opts.isFloor]
 */
export function classifyAudienceStateLoose(opts) {
  if (typeof opts === "string") {
    // Back-compat for legacy call sites: (status, matchCount).
    return classifyAudienceStateLoose({ status: opts, matchCount: arguments[1] });
  }
  return classifyAudienceState({
    status: opts.status,
    meta_match_count: opts.matchCount ?? null,
    meta_delivery_status: opts.deliveryStatus ?? null,
    meta_operation_status: opts.operationStatus ?? null,
    meta_match_count_is_floor: opts.isFloor ?? false,
    // The Loose variant doesn't carry past_customers_audience_id — synthesize
    // a truthy placeholder when status === "uploaded" so the "ready" branch
    // works. Callers that need strict id-presence should use classifyAudienceState.
    past_customers_audience_id: opts.status === "uploaded" ? "synthetic" : null,
  });
}

/**
 * Can this audience be used to seed Advantage+ Audience targeting and exclude
 * past customers?
 *
 * Authoritative path: delivery_status === 200 → yes, Meta says it's deliverable
 * regardless of count.
 *
 * Legacy fallback (no delivery_status yet): trust the match_count gate, but
 * deny when is_floor is set — the count is approximate and we have no
 * authoritative signal to override it. Mirrors prior behavior where the
 * is_approximate proxy blocked seeding for safety.
 */
export function canSeedAudience(list) {
  if (!list || classifyAudienceState(list) !== "ready") return false;
  if (list.meta_delivery_status === DELIVERY_READY) return true;
  return list.meta_match_count_is_floor !== true;
}

/**
 * Can this audience anchor a dedicated retention ad set? Stricter gate:
 * Meta must say it's deliverable AND we must have a real (non-floored)
 * match count ≥ 1000. Below 1000 Meta hides the exact count behind the
 * privacy floor, so we can't verify scale and won't commit a separate ad
 * set's budget to it.
 */
export function canUseRetention(list) {
  if (!list || classifyAudienceState(list) !== "ready") return false;

  // Authoritative path: we have Meta's signals.
  if (list.meta_delivery_status === DELIVERY_READY) {
    if (list.meta_match_count_is_floor) return false;
    return (
      list.meta_match_count != null
      && list.meta_match_count >= META_MIN_AUDIENCE_FOR_RETENTION
    );
  }

  // Fallback for legacy rows — is_floor (set via the heuristic proxy in
  // currentState.js for pre-migration data) also blocks retention.
  if (list.meta_match_count_is_floor) return false;
  return (
    list.meta_match_count != null
    && list.meta_match_count >= META_MIN_AUDIENCE_FOR_RETENTION
  );
}
