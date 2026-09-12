/**
 * The campaign strategy document — one record for every decision a campaign rests on.
 *
 * ## Why this exists
 *
 * The strategy currently lives in eight loose keys on `conversations.metadata`
 * (active_product_id, economics_pin, campaign_diagnosis, approved_ad_scenes,
 * build_method, active_plan_id, campaign_geo_address, strategist_cache), each written
 * by a different tool, read by a different reader, and scoped by a rule invented at its
 * own call site. Nearly every strategy bug in this repo is a consequence of that:
 *
 *   - `awareness` vs `awareness_level` — one concept, two names, the readers read the
 *     silent one and the guidance never fired for months.
 *   - The economics pin lags the conversation by a turn, so a diagnosis ran purchase
 *     arithmetic on a leads campaign and the ad set shipped with the wrong event.
 *   - The pin is scoped to the product inline in runBlot, the diagnosis is scoped
 *     separately, and `objective` has to be read from the diagnosis first and the pin
 *     second because the two disagree.
 *
 * None of those are careless. They are what happens when one concept has no single home.
 *
 * ## ⚠️ A JSONB KEY, NOT A TABLE, AND THAT IS DELIBERATE
 *
 * campaignDiagnosis.js already makes this argument and it applies with more force here:
 * migrations in this repo do not reliably reach production, and a beat gated on a
 * column that does not exist would wedge planning for EVERY account. One key needs no
 * DDL, ships the same day it is written, and can be promoted to a real table later once
 * the field list has stopped moving. Promotion is cheap; a wedged planning path is not.
 *
 * ## The status is the point
 *
 * Every field carries its own status rather than being merely present or absent,
 * because "we have not decided" and "we decided and then something upstream changed"
 * are different situations that currently look identical. The second one is the whole
 * reason the offer can silently invalidate break-even today: the offer is recorded, the
 * economics are recorded, and nothing connects them.
 */

export const CAMPAIGN_STRATEGY_KEY = "campaign_strategy";

/** Bump when a field's SHAPE changes incompatibly. Readers tolerate older versions. */
export const STRATEGY_VERSION = 1;

export const STATUS = Object.freeze({
  /** Nobody has decided. The beat that owns this field is still open. */
  UNSET: "unset",
  /** Blot put a value up and the owner has not answered it. Usable, NOT attributable. */
  PROPOSED: "proposed",
  /** The owner agreed, corrected, or named it themselves. Safe to say "we decided". */
  SETTLED: "settled",
  /** It was settled, then something it depends on moved. Needs re-confirming. */
  STALE: "stale",
});

/**
 * How a field got its value. Kept separate from status because they answer different
 * questions: status is "how firm is this", source is "whose idea was it".
 *
 * ⚠️ `owner_stated` and `owner_agreed` are NOT the same and the difference is
 * load-bearing. diagnosisWasAgreed already draws this line: a value Blot proposed and
 * the owner never answered may be USED and may not be ATTRIBUTED. "We agreed to target
 * problem-aware buyers" is a false sentence when nobody agreed, and it is exactly the
 * kind of false sentence that costs an owner's trust the moment they notice it.
 */
export const SOURCE = Object.freeze({
  OWNER_STATED: "owner_stated",
  OWNER_AGREED: "owner_agreed",
  OWNER_CORRECTED: "owner_corrected",
  BLOT_PROPOSED: "blot_proposed",
  BLOT_DERIVED: "blot_derived",
  CARRIED_FORWARD: "carried_forward",
});

/**
 * The fields, and which beat owns each one.
 *
 * ⚠️ ONE WRITER PER FIELD. The `beat` column is not documentation, it is the rule: if
 * two beats need to write the same field, that is the signal the field is really two
 * fields. `objective` is the cautionary tale — the budget tool and the diagnosis tool
 * both wrote it, they disagreed for eleven minutes, and a campaign was built wrong.
 */
export const FIELDS = Object.freeze({
  product: { beat: "product", scopes: true },
  /**
   * ⚠️ THREE FIELDS ON ONE BEAT, AND THAT IS THE POINT OF THE BEAT. "What are you
   * spending and what do you want out of it" is one question a person asks once. Split
   * across a goal rung and two budget rungs, it asked twice about the same thing on
   * consecutive turns. The pricing needs both, so the economics settle here too.
   */
  objective: { beat: "brief" },
  budget: { beat: "brief" },
  economics: { beat: "brief" },
  diagnosis: { beat: "audit" },
  lead_destination: { beat: "audit" },
  /**
   * ⚠️ THESE TWO USED TO LIVE ON THE DIAGNOSIS, RECORDED SILENTLY ALONGSIDE IT. So the
   * owner never saw either one put to them, and every angle derived from a buyer nobody
   * had agreed. They are separate beats now because they are separate questions and the
   * second depends on the first.
   */
  buyer_thesis: { beat: "icp" },
  awareness: { beat: "awareness" },
  offer: { beat: "offer" },
  geo: { beat: "structure" },
  structure: { beat: "structure" },
  angles: { beat: "angles" },
  scenes: { beat: "pictures" },
});

export const FIELD_NAMES = Object.freeze(Object.keys(FIELDS));

/**
 * What a change invalidates. Read as: changing the KEY makes each listed field STALE.
 *
 * ⚠️ THIS GRAPH IS THE WHOLE FEATURE. Two live bugs are single edges here:
 *
 *   - `offer → economics`. An offer costs margin and margin sets break-even. Today the
 *     offer is confirmed at the angles beat, applyOfferToEconomics folds it in at build
 *     time, and nothing tells the owner the budget they agreed to was priced without
 *     it. One edge turns that into a visible "your break-even moved" instead.
 *   - `objective → economics`. The pin is priced for an objective. Change the objective
 *     and every number it holds belongs to a different campaign. diagnose_campaign
 *     already refuses on this mismatch; the edge is what makes the refusal unnecessary.
 *
 * `product` is absent on purpose: switching products invalidates EVERYTHING, which
 * `scopes: true` above handles by making the whole document product-scoped. A per-field
 * cascade would be a slower way to say the same thing.
 */
export const INVALIDATES = Object.freeze({
  objective: ["economics", "budget", "lead_destination", "structure", "angles"],
  budget: ["economics", "structure"],
  offer: ["economics", "angles"],
  buyer_thesis: ["angles"],
  awareness: ["angles", "scenes"],
  angles: ["scenes"],
  geo: ["structure"],
});

/** A field that has never been touched. Not stored — absence means this. */
export function emptyField() {
  return { value: null, status: STATUS.UNSET, source: null, at: null, owner_said: null };
}

/**
 * A fresh document for one product.
 *
 * Fields are NOT pre-populated with empty entries. An absent key and an unset field
 * mean the same thing, and storing thirteen empty objects on every conversation would
 * put bytes in the database to express "nothing has happened yet".
 */
export function emptyStrategy({ productId = null, nowIso = null } = {}) {
  const at = nowIso || new Date().toISOString();
  return {
    version: STRATEGY_VERSION,
    product_id: productId,
    created_at: at,
    updated_at: at,
    fields: {},
    /**
     * ⚠️ THE REASONING, AND IT IS ALREADY BEING PAID FOR.
     *
     * The strategist writes two things in plain language on every build: `bet`, its
     * thesis for why this campaign is shaped the way it is, and `restraint_reasons`,
     * what it is deliberately NOT doing and why. The restraints reach the plan brief.
     * The bet has never reached the owner at all — its only readers are the
     * re-strategize-on-edit path, so a paragraph of real strategic reasoning is
     * generated, billed and discarded on every single campaign.
     *
     * They live at the document root rather than on a field because they describe the
     * whole strategy, not one decision. Untracked by status for the same reason: a
     * narration has no lifecycle to be settled or stale.
     */
    bet: null,
    restraints: [],
  };
}

/**
 * The offer, in one shape.
 *
 * ⚠️ IT HAS ALWAYS HAD TWO. The diagnosis records a bare phrase ("20% off first
 * order"); the build takes a structured object carrying the margin impact that
 * break-even depends on. Every reader has had to know which one it was handed, and the
 * places that did not know simply read `.description` off a string and got undefined.
 *
 * ⚠️ NEVER INVENT THE ECONOMICS. A phrase carries no margin number, so the normalized
 * form leaves it null. A margin impact nobody computed must not arrive downstream
 * looking computed — it flows straight into break-even, and a confident wrong number
 * there is worse than an honest absent one.
 *
 * `null` in, `null` out: no offer is a real decision meaning full price, not a gap.
 */
export function normalizeOffer(value) {
  if (value == null) return null;
  if (typeof value === "string") {
    const description = value.trim();
    if (!description) return null;
    return {
      type: null,
      description,
      margin_impact_pct_points: null,
      aov_impact_pct: null,
      new_customers_only: null,
      applies_to_ad_index: null,
    };
  }
  if (typeof value !== "object") return null;
  return {
    type: value.type ?? null,
    description: value.description ?? null,
    margin_impact_pct_points: Number.isFinite(value.margin_impact_pct_points)
      ? value.margin_impact_pct_points : null,
    aov_impact_pct: Number.isFinite(value.aov_impact_pct) ? value.aov_impact_pct : null,
    new_customers_only: value.new_customers_only ?? null,
    applies_to_ad_index: Number.isInteger(value.applies_to_ad_index)
      ? value.applies_to_ad_index : null,
  };
}

/**
 * The economics, in one shape.
 *
 * ⚠️ SAME LESSON AS normalizeOffer, AND THE COST OF IGNORING IT IS HIGHER. Two producers
 * write this field: the chat budget beat, from the economics pin, and the build, from
 * the emitted plan. They hold overlapping but differently-named numbers, and a reader
 * handed the wrong one silently gets undefined where it expected a break-even. That is
 * exactly how a plan once told an owner it could not say when to scale while carrying
 * the break-even it needed two keys away.
 *
 * Every number is optional and stays null when its producer does not have it. A
 * projection has no target CPA; a plan has no confidence band. Nulls are honest.
 */
export function normalizeEconomics(value) {
  if (!value || typeof value !== "object") return null;
  const num = (v) => (Number.isFinite(v) ? v : null);
  return {
    revenue_per_order_cents: num(value.revenue_per_order_cents),
    margin_pct: num(value.margin_pct ?? value.margin_percent),
    break_even_cents: num(value.break_even_cents),
    target_cpa_cents: num(value.target_cpa_cents),
    projected_cpa_cents: num(value.projected_cpa_cents ?? value.expected_cpa_cents),
    projected_cpa_range_cents: value.projected_cpa_range_cents ?? null,
    projected_source: value.projected_source ?? null,
    projected_confidence: value.projected_confidence ?? null,
    engine: value.engine ?? null,
  };
}

/**
 * The objective, in one shape.
 *
 * ⚠️ THE THIRD TIME THIS REPO HAS HAD TWO SHAPES FOR ONE FIELD, AND IT WAS NEARLY THE
 * FOURTH. `set_campaign_goal` records {objective, why} because the REASON is the whole
 * point of the goal beat; the economics pin and the diagnosis both carry a bare string.
 * A reader handed the wrong one gets `undefined` where it expected an objective and
 * silently prices the wrong campaign — which is the exact bug the goal beat exists to
 * end, reintroduced one layer down.
 *
 * Accepts either. `why` stays null when the producer had no reason to give, because a
 * rationale nobody wrote must not be invented to fill the shape.
 */
export function normalizeObjective(value) {
  if (value == null) return null;
  const raw = typeof value === "string" ? { objective: value } : value;
  if (typeof raw !== "object") return null;
  const objective = typeof raw.objective === "string"
    ? raw.objective.replace(/^OUTCOME_/, "").toUpperCase()
    : null;
  if (!objective) return null;
  return { objective, why: typeof raw.why === "string" && raw.why.trim() ? raw.why.trim() : null };
}

/** True when `name` is a field this document knows about. */
export function isFieldName(name) {
  return Object.prototype.hasOwnProperty.call(FIELDS, name);
}

/** Which beat owns a field, or null for an unknown name. */
export function beatForField(name) {
  return isFieldName(name) ? (FIELDS[name].beat || null) : null;
}
