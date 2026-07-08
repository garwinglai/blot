/**
 * buildPlanSummary — curate the analysis-relevant slice of a Blot-built plan.
 *
 * A campaign's `plan_data` carries 70+ keys, most of it push.js plumbing. For the analyzer we
 * want the strategy the campaign LAUNCHED on and — crucially — the numbers worth judging it
 * against. Persisted plans DO NOT carry point ROAS/conversion projections or rate bands (those
 * live at build time and are dropped by llmPlanToPlanData). What survives is CPA-centric and
 * already honest:
 *
 *   - break_even_cpa_cents  — the profit line, deterministic from price × margin. This is TRUTH,
 *                             not an estimate. It is the bar the read judges profit against.
 *   - target_cpa_cents      — the goal Blot set (a fraction of gross margin).
 *   - expected_cpa_cents    — the ONE projection, carried WITH its confidence + source. Not a
 *                             compounded fantasy; a single point tagged with how much to trust it
 *                             and where it came from (the owner's own number, past campaigns, or
 *                             cited research). The read weights it by that, never grades against it.
 *   - decision_notes        — the risks Blot FLAGGED at launch (profitability gap, thin pixel,
 *                             substituted optimization event). The read checks whether they came true.
 *   - the thesis            — objective, budget, product, geo, audience, angle — the bet's shape.
 *
 * Handles both the live v5 shape (llmPlanToPlanData: CPA at top level, ad sets under campaigns[],
 * risks in decision_notes) and legacy v4 (CPA under economics, top-level ad_sets, audit.entries).
 *
 * Returns null for imported campaigns (no plan) or a plan with no real content.
 */
import { formatGeoSummary } from "@/lib/ads/plan/helpers/geoSummary";

export function buildPlanSummary(pd) {
  // Every real plan has an objective. No objective = not a plan (imported campaign or a stub).
  if (!pd || !pd.objective) return null;
  const econ = pd.economics || {};

  const adSets = collectAdSets(pd);
  const audience = adSets.length ? adSets.map(readAdSet).filter(Boolean) : null;

  return {
    built_at: pd.built_at || pd.audit?.created_at || null,
    objective: pd.objective,
    budget: budgetDisplay(pd),
    product: readProduct(pd.product_focus),
    geo: formatGeoSummary(pd),
    audience,
    angle: firstAngle(adSets),

    // THE BAR — what the read judges against. break-even is truth; target is the goal;
    // expected is the projection, carried WITH confidence + source so the read can weight it.
    break_even_cpa_cents: pd.break_even_cpa_cents ?? econ.break_even_cpa_cents ?? null,
    target_cpa_cents: pd.target_cpa_cents ?? econ.target_cpa_cents ?? null,
    expected_cpa_cents: pd.expected_cpa_cents ?? econ.expected_cpa_cents ?? null,
    expected_cpa_confidence: pd.expected_cpa_confidence ?? null,
    expected_cpa_source: pd.expected_cpa_source ?? null,

    // THE FLAGGED RISKS — concerns Blot raised at launch, for the read to check against reality.
    flagged_risks: Array.isArray(pd.decision_notes) && pd.decision_notes.length
      ? pd.decision_notes.map((n) => ({
          severity: n.severity || "info",
          title: n.title || "",
          detail: clip(n.detail, 400),
        }))
      : null,
  };
}

// Flatten ad sets from either shape: v5 nests them under campaigns[]; v4 keeps a top-level array.
function collectAdSets(pd) {
  if (Array.isArray(pd.campaigns) && pd.campaigns.length) {
    return pd.campaigns.flatMap((c) => (Array.isArray(c.ad_sets) ? c.ad_sets : []));
  }
  return Array.isArray(pd.ad_sets) ? pd.ad_sets : [];
}

// Compact one ad set to role + the dials that were set, so the read can judge audience fit.
function readAdSet(as) {
  if (!as) return null;
  const t = as.targeting || {};
  const min = t.age_min ?? t.age_range?.min ?? null;
  const max = t.age_max ?? t.age_range?.max ?? null;
  const countries = t.countries || t.geo_locations?.countries || null;
  const interests = Array.isArray(t.interests)
    ? t.interests.map((i) => i?.name || (typeof i === "string" ? i : null)).filter(Boolean).slice(0, 6)
    : [];
  return {
    role: as.role || as.audience_type || as.audience_role || null,
    age: min != null && max != null ? `${min}-${max}` : null,
    geo: countries && countries.length ? countries : null,
    ...(interests.length ? { interests } : {}),
  };
}

// The angle lives in the first ad set's creative brief now (angles decided at the creative phase).
function firstAngle(adSets) {
  for (const as of adSets) {
    const cb = as?.creative_brief;
    if (!cb) continue;
    if (typeof cb === "string" && cb.trim()) return cb.trim();
    if (typeof cb === "object" && typeof cb.angle === "string" && cb.angle.trim()) return cb.angle.trim();
  }
  return null;
}

function readProduct(pf) {
  if (!pf || !pf.name) return null;
  return {
    name: pf.name,
    price_cents: pf.price_cents ?? pf.aov_cents ?? null,
    margin_percent: pf.margin_percent ?? pf.margin_pct ?? null,
    landing_url: pf.landing_url || pf.landing_page_url || pf.product_url || null,
  };
}

function budgetDisplay(pd) {
  if (typeof pd.budget_display === "string") return pd.budget_display;
  const cents = pd.daily_budget_cents ?? pd.budget_cents ?? econOf(pd).min_daily_budget_cents ?? null;
  if (!Number.isFinite(cents) || cents <= 0) return null;
  const dollars = Math.round(cents / 100);
  return pd.budget_period === "lifetime" ? `$${dollars} total` : `$${dollars}/day`;
}

function econOf(pd) {
  return pd.economics || {};
}

function clip(s, max) {
  if (typeof s !== "string") return null;
  const t = s.trim();
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
}
