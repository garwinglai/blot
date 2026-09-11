/**
 * Project the eight existing metadata keys into the strategy document.
 *
 * ## Why an adapter instead of a migration turn
 *
 * Adopting the document means changing a writer and a reader in different files, and
 * there are more than twenty readers. Switching them in one commit would mean every
 * in-flight conversation on the platform loses its budget, its diagnosis and its
 * approved shots at deploy time — the owner mid-build sees Blot ask which product this
 * campaign is for. So the document is authoritative where it has a field, and the old
 * keys fill the gaps underneath it. A field becomes "migrated" the moment something
 * writes it; nothing has to be coordinated.
 *
 * ⚠️ THE DOCUMENT ALWAYS WINS, FIELD BY FIELD, NEVER WHOLESALE. A document that exists
 * but has only `budget` must still read `awareness` from the diagnosis, or the first
 * tool to adopt the document would blank every field it does not yet write.
 *
 * ⚠️ THIS FILE IS TEMPORARY AND SHOULD BE DELETED. It has exactly one job and a defined
 * end: when every field in FIELDS has a real writer, this projection stops changing any
 * answer and becomes dead weight that quietly keeps the old keys alive. Delete it then,
 * in a release AFTER its last reader dies — never in the same one.
 *
 * ## STATUS 2026-09-11: every field now has a writer. DO NOT DELETE THIS YET.
 *
 * All thirteen are written for real:
 *   product          runBlot, on a product change (the patch that scopes the document)
 *   objective        set_campaign_goal, and confirm_campaign_diagnosis on a correction
 *   budget           consult_budget_assessment, only when the owner names a number
 *   economics        consult_budget_assessment, then the build reconciles it
 *   diagnosis        diagnose_campaign
 *   buyer_thesis     confirm_campaign_diagnosis
 *   awareness        confirm_campaign_diagnosis
 *   lead_destination confirm_campaign_diagnosis
 *   offer            confirm_campaign_diagnosis, then the build
 *   geo              the build
 *   structure        the build
 *   angles           confirm_angles
 *   scenes           confirm_ad_scenes
 *
 * ⚠️ THE REMAINING CONDITION IS DATA, NOT CODE, AND IT IS THE WHOLE REASON THIS EXISTS.
 * Every conversation ALREADY IN FLIGHT holds its strategy only in the old keys. Deleting
 * the projection today blanks the budget, the diagnosis and the approved shots for every
 * owner currently mid-build — they would watch Blot ask which product this campaign is
 * for, halfway through building it. That is precisely the failure this adapter was
 * written to prevent, and "all the writers exist now" does not change it.
 *
 * So it goes when those conversations have aged out, not when this list filled up.
 * Until then it costs one read-time merge and changes no answer for any conversation
 * that has written a field.
 */

import {
  STATUS, SOURCE, emptyStrategy, normalizeOffer, normalizeEconomics, normalizeObjective,
} from "./strategyShape";
import { CAMPAIGN_DIAGNOSIS_KEY } from "@/lib/ads/business/campaignDiagnosis";

/** One projected field, in the document's shape. */
function f(value, status, source, at = null) {
  return { value, status, source, at, owner_said: null, stale_since: null, stale_because: null };
}

/**
 * How firmly does the diagnosis hold its derived fields?
 *
 * Mirrors diagnosisWasAgreed exactly rather than re-deciding it. Three ways off that
 * rung and only one of them is agreement:
 *   - approved / corrected → the owner moved. SETTLED, attributable.
 *   - skipped → they waved the read away. The rung ended; they did not endorse its
 *     contents, so its awareness call stays PROPOSED.
 *   - bypassed / self-released → nobody answered. PROPOSED, on the record's own terms.
 */
function diagnosisStanding(d) {
  if (d?.settled_at && d?.outcome === "approved") return [STATUS.SETTLED, SOURCE.OWNER_AGREED];
  if (d?.settled_at && d?.outcome === "corrected") return [STATUS.SETTLED, SOURCE.OWNER_CORRECTED];
  return [STATUS.PROPOSED, SOURCE.BLOT_PROPOSED];
}

/**
 * Build the projection for one product from the legacy keys. Returns `{}` when there
 * is nothing to project, so the caller can spread it unconditionally.
 */
export function projectLegacyFields(conversation, { productId } = {}) {
  const meta = conversation?.metadata || {};
  if (!productId) return {};
  const out = {};

  // ── the economics pin: two fields, one key ────────────────────────────────
  const pin = meta.economics_pin?.product_id === productId ? meta.economics_pin : null;
  if (pin) {
    // The objective's ORIGIN is the whole reason the pin records one: "we do not know
    // how this objective got here" must not read as the owner having chosen it.
    const stated = pin.objective_origin === "user_stated";
    out.objective = f(
      normalizeObjective(pin.objective),
      STATUS.SETTLED,
      stated ? SOURCE.OWNER_STATED : SOURCE.BLOT_DERIVED,
      pin.pinned_at || null,
    );
    // Computed, never stated — so SETTLED but never attributable to the owner.
    out.economics = f(normalizeEconomics(pin), STATUS.SETTLED, SOURCE.BLOT_DERIVED, pin.pinned_at || null);
  }

  // ── the diagnosis: five fields, one key ───────────────────────────────────
  const d = meta[CAMPAIGN_DIAGNOSIS_KEY];
  const diag = (d && d.product_id === productId && d.proposed_at) ? d : null;
  if (diag) {
    const [status, source] = diagnosisStanding(diag);
    const at = diag.settled_at || diag.proposed_at || null;

    // The facts half is Blot's grounded read, stamped before the owner saw a word of
    // it — so it is SETTLED as a record of what the tools returned, and its source is
    // derived. Nobody agrees to a fact sheet.
    out.diagnosis = f({
      facts: diag.facts ?? null,
      must_not_claim: Array.isArray(diag.must_not_claim) ? diag.must_not_claim : [],
      first_campaign: Boolean(diag.first_campaign),
    }, STATUS.SETTLED, SOURCE.BLOT_DERIVED, diag.proposed_at || null);

    if (diag.buyer_thesis) out.buyer_thesis = f(diag.buyer_thesis, status, source, at);
    if (diag.awareness) out.awareness = f(diag.awareness, status, source, at);
    if (diag.lead_destination) out.lead_destination = f(diag.lead_destination, status, source, at);

    // ⚠️ A CORRECTED OBJECTIVE OUTRANKS THE PIN, because the pin is written by the
    // budget tool and lags the conversation by a turn. This is the same precedence
    // runBlot already applies by hand (`diagnosis?.objective || pin?.objective`), moved
    // to the one place that now owns the field.
    if (diag.objective) out.objective = f(normalizeObjective(diag.objective), status, source, at);

    // ⚠️ TWO SHAPES FOR ONE CONCEPT, NORMALIZED HERE. The diagnosis records the offer
    // as a bare phrase; the build takes a structured object with a margin impact. They
    // have never been the same type. Everything downstream gets the object shape, with
    // the loose phrase carried as its description and the economics left null rather
    // than invented — a margin number nobody computed must not look computed.
    if (diag.offer !== undefined) {
      out.offer = f(normalizeOffer(diag.offer), status, source, at);
    }
  }

  // ── the rest: one field each ──────────────────────────────────────────────
  if (meta.active_product_id === productId) {
    out.product = f(productId, STATUS.SETTLED, SOURCE.OWNER_STATED, null);
  }

  const scenes = Array.isArray(meta.approved_ad_scenes) ? meta.approved_ad_scenes : null;
  if (scenes?.length) {
    // Approval is per-ad; the field is settled only once every shot has the owner's go,
    // which is the same rule build_campaign's picture gate applies.
    const allApproved = scenes.every((s) => s?.approved_at);
    out.scenes = f(
      scenes,
      allApproved ? STATUS.SETTLED : STATUS.PROPOSED,
      allApproved ? SOURCE.OWNER_AGREED : SOURCE.BLOT_PROPOSED,
      null,
    );
  }

  if (meta.campaign_geo_address) {
    out.geo = f({ address: meta.campaign_geo_address }, STATUS.SETTLED, SOURCE.OWNER_STATED, null);
  }

  return out;
}

/**
 * The document a reader should actually use: the real one, with legacy filling only
 * the fields it does not yet carry.
 *
 * ⚠️ NEVER PERSIST THE RESULT. Writing a projection back would freeze a guess at the
 * old keys' meaning into the record, and the next real write would then look like a
 * change rather than a first decision — cascading staleness across fields nobody
 * touched. This is a read-time view. persistStrategyField is the only writer.
 */
export function readStrategyWithLegacy(conversation, { productId } = {}) {
  const doc = conversation?.metadata?.campaign_strategy;
  const real = (doc && typeof doc === "object" && doc.product_id === productId) ? doc : null;
  const legacy = projectLegacyFields(conversation, { productId });

  if (!real) {
    if (!Object.keys(legacy).length) return null;
    return { ...emptyStrategy({ productId }), fields: legacy, projected: true };
  }
  return { ...real, fields: { ...legacy, ...(real.fields || {}) } };
}
