/**
 * buildAvailabilityManifest — the "what does Blot actually know about this user?"
 * map (BLOT-GENERIC-STRATEGIST-PLAN.md A4 + the A3 grounding refinement).
 *
 * The strategist reads this so its grounding is HONEST: for any dimension marked
 * `absent`, it must say "I don't have your X — here's my default; correct me"
 * rather than bluff (the slop failure mode) or false-alarm "I don't have X" when
 * we actually do. It distinguishes absent-because-empty from
 * absent-because-not-loaded only insofar as context_snapshot represents it; the
 * caller is responsible for passing a loaded snapshot.
 *
 * Pure function over the verified context_snapshot shape (loadContext.js):
 *   business.{brand_kit, products, aov_cents, margin_pct, has_cohort, cohort}
 *   meta.{connected, ad_account_id, pixel_id, pixels}
 *   snapshot_at
 *
 * Staleness: a single snapshot_at age (context_snapshot has one timestamp, not
 * per-dimension). Older than STALE_AFTER_DAYS → stale=true so the caller can
 * trigger a refresh. Unknown age → stale=false (don't false-alarm).
 *
 * `asOf` is injectable (ms or ISO) so staleness is deterministically testable.
 */

const STALE_AFTER_DAYS = 7;
const DAY_MS = 86_400_000;

const mark = (present) => (present ? "present" : "absent");

export function buildAvailabilityManifest(contextSnapshot, { asOf } = {}) {
  const cs = contextSnapshot || {};
  const biz = cs.business || {};
  const brand = biz.brand_kit || {};
  const meta = cs.meta || {};

  const brandVoicePresent = !!(
    (brand.voice && String(brand.voice).trim()) ||
    (brand.description && String(brand.description).trim()) ||
    (Array.isArray(brand.value_props) && brand.value_props.length > 0)
  );

  const economicsPresent = Number(biz.aov_cents) > 0 && Number(biz.margin_pct) > 0;

  const snapshotAgeDays = ageDays(cs.snapshot_at, asOf);

  return {
    brand_voice: mark(brandVoicePresent),
    products: mark(Array.isArray(biz.products) && biz.products.length > 0),
    product_economics: mark(economicsPresent),
    past_customers: mark(biz.has_cohort === true || !!biz.cohort),
    meta_connection: mark(meta.connected === true || !!meta.ad_account_id),
    pixel: mark(!!meta.pixel_id || (Array.isArray(meta.pixels) && meta.pixels.length > 0)),
    snapshot_age_days: snapshotAgeDays,
    stale: snapshotAgeDays != null && snapshotAgeDays > STALE_AFTER_DAYS,
  };
}

function ageDays(snapshotAt, asOf) {
  if (!snapshotAt) return null;
  const then = Date.parse(snapshotAt);
  if (Number.isNaN(then)) return null;
  const now = asOf == null ? Date.now() : (typeof asOf === "number" ? asOf : Date.parse(asOf));
  if (Number.isNaN(now)) return null;
  return Math.max(0, Math.floor((now - then) / DAY_MS));
}
