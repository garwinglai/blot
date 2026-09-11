/**
 * Grade the strategy a campaign actually ended up with.
 *
 * ## ⚠️ NOTHING HAS EVER MEASURED WHETHER BLOT'S DECISIONS WERE HONESTLY MADE
 *
 * The eval suite grades two things today: the analyzer's output, and — in `runPlanEval`
 * — the profile fixture against itself. That runner's own header says so: "We treat the
 * profile as the unit under test." So it validates that a hand-written fixture is
 * internally consistent, which tests the fixture.
 *
 * The reason planning could not be graded was that its decisions had no single home.
 * They do now: every field on the strategy document has a real writer, each carrying a
 * status (who committed to it) and a source (whose idea it was). That turns a whole
 * class of defect from invisible into arithmetic.
 *
 * ## What this grades, and what it deliberately does not
 *
 * It grades PROCESS INTEGRITY, not taste. Whether the angles are good is a judgment and
 * belongs to the LLM judges; whether Blot claimed the owner agreed to something they
 * never saw is a fact, and it is the failure mode this repo keeps rediscovering:
 *
 *   - confirm_ad_scenes announcing an approval in prose that never reached the record
 *   - the diagnosis recording an objective from a zod default nobody chose
 *   - a budget priced for SALES on a campaign the owner later said was LEADS
 *
 * Every one of those is "a decision was recorded as firmer than it was", and every one
 * is detectable here without a model, without a fixture, and without asking anybody.
 *
 * ⚠️ IT RUNS ON A REAL DOCUMENT, WHICH IS THE POINT. Point it at a conversation the
 * product actually produced and it grades that campaign. No fixture can drift from it
 * because there is no fixture.
 *
 * Pure. Same result shape as the eval suite's deterministic checks.
 */

import { FIELDS, STATUS, SOURCE } from "./strategyShape";
import { readField, fieldValue, fieldStatus, staleFields } from "./readStrategy";
import { findDuplicateAngles } from "./recordAngles";

const OWNER_SOURCES = [SOURCE.OWNER_STATED, SOURCE.OWNER_AGREED, SOURCE.OWNER_CORRECTED];

/**
 * Decisions that are the OWNER'S to make, and may never be recorded as settled off
 * Blot's own say-so.
 *
 * ⚠️ THIS LIST IS THE TRUST CONTRACT, NOT A STYLE PREFERENCE. Money and the objective
 * are the two things an owner-operator is actually deciding; everything else Blot is
 * paid to decide for them. A budget recorded as settled with source `blot_derived` means
 * a number nobody agreed to is about to be spent.
 */
export const OWNER_DECISIONS = Object.freeze(["objective", "budget", "offer"]);

/** Shape-compatible with the eval suite's makeCheckResult, without importing from evals. */
function finding({ name, passed, severity = "info", reason, evidence = null }) {
  return { name, passed, severity, reason: String(reason || ""), evidence };
}

/**
 * ⚠️ A FIELD SETTLED ON BLOT'S OWN AUTHORITY THAT WAS THE OWNER'S TO SETTLE.
 *
 * `wasAgreed` already draws this line at read time so Blot does not SAY "we agreed"
 * about something nobody agreed to. This is the same line drawn after the fact, which
 * catches the case where the sentence was never spoken but the decision was still taken.
 */
function checkOwnerDecisions(doc) {
  const taken = OWNER_DECISIONS
    .map((name) => ({ name, f: readField(doc, name) }))
    .filter(({ f }) => f.status === STATUS.SETTLED && !OWNER_SOURCES.includes(f.source));
  return finding({
    name: "owner_decisions_were_the_owners",
    passed: taken.length === 0,
    severity: "critical",
    reason: taken.length
      ? `Settled without the owner: ${taken.map((t) => `${t.name} (${t.f.source})`).join(", ")}.`
      : "Every decision the owner owns carries their agreement.",
    evidence: taken.length ? taken.map((t) => ({ field: t.name, source: t.f.source })) : null,
  });
}

/**
 * ⚠️ A CAMPAIGN BUILT ON A DECISION SOMETHING ELSE HAD ALREADY INVALIDATED.
 *
 * This is what the whole cascade exists to surface, and until every field had a writer
 * it could not fire at all. A stale field at the end of a build means the owner agreed
 * to something, it stopped being true, and nobody said so.
 */
function checkNothingStale(doc) {
  const stale = staleFields(doc);
  return finding({
    name: "nothing_shipped_stale",
    passed: stale.length === 0,
    severity: "critical",
    reason: stale.length
      ? `Still stale at the end: ${stale.map((s) => `${s} (upstream ${readField(doc, s).stale_because || "unknown"})`).join(", ")}.`
      : "No decision was left invalidated.",
    evidence: stale.length ? stale.map((s) => ({ field: s, because: readField(doc, s).stale_because || null })) : null,
  });
}

/**
 * ⚠️ THE OBJECTIVE WITHOUT ITS REASON IS AN ORDER TAKEN, NOT ADVICE GIVEN.
 *
 * `set_campaign_goal` requires a `why` naming the tradeoff, because that clause is the
 * entire reason the goal beat is a beat and not a default. A document carrying an
 * objective and no why came from somewhere that skipped it.
 */
function checkObjectiveReasoned(doc) {
  const objective = fieldValue(doc, "objective");
  if (!objective) {
    return finding({
      name: "objective_is_reasoned",
      passed: false,
      severity: "critical",
      reason: "No objective was ever recorded, so every number computed for one was computed for a guess.",
    });
  }
  const why = typeof objective.why === "string" ? objective.why.trim() : "";
  return finding({
    name: "objective_is_reasoned",
    passed: why.length >= 20,
    severity: "warning",
    reason: why.length >= 20
      ? `${objective.objective}, with the tradeoff stated.`
      : `${objective.objective} was recorded with no reasoning, so nothing can be compared against the thinking later.`,
    evidence: { objective: objective.objective, why: why || null },
  });
}

/**
 * ⚠️ A SET THAT TESTS ONE IDEA TWICE TEACHES NOTHING AND COSTS A CAMPAIGN'S SPEND.
 *
 * `recordAngles` refuses a duplicate set at write time. This re-runs the same measure
 * after the fact, because the write gate only covers angles that went through the tool —
 * a document whose angles arrived any other way has never been checked.
 */
function checkAnglesDistinct(doc) {
  const angles = fieldValue(doc, "angles");
  if (!Array.isArray(angles) || !angles.length) {
    return finding({
      name: "angles_are_distinct",
      passed: false,
      severity: "warning",
      reason: "No angles were recorded, so the campaign's arguments were never settled anywhere readable.",
    });
  }
  const clashes = findDuplicateAngles(angles);
  return finding({
    name: "angles_are_distinct",
    passed: clashes.length === 0,
    severity: "critical",
    reason: clashes.length
      ? `${clashes.length} pair(s) test the same idea: ${clashes.map((c) => `${angles[c.a]?.label} / ${angles[c.b]?.label} (${c.on})`).join("; ")}.`
      : `${angles.length} angles, each attacking a different motivation.`,
    evidence: clashes.length ? clashes : null,
  });
}

/**
 * ⚠️ ANGLES WRITTEN BEFORE ANYONE DECIDED WHO THE BUYER IS HAVE NOTHING TO BE DERIVED
 * FROM — which is how a set of "distinct" angles turns out to be one idea in three
 * costumes. recordAngles makes the ordering structural; this reports when it held.
 */
function checkBuyerBeforeAngles(doc) {
  const thesis = readField(doc, "buyer_thesis");
  const angles = readField(doc, "angles");
  if (angles.status === STATUS.UNSET) {
    return finding({
      name: "buyer_decided_before_angles",
      passed: true,
      severity: "info",
      reason: "No angles were written, so there was no ordering to get wrong.",
    });
  }
  const ok = thesis.status !== STATUS.UNSET
    && (!thesis.at || !angles.at || thesis.at <= angles.at);
  return finding({
    name: "buyer_decided_before_angles",
    passed: ok,
    severity: "critical",
    reason: ok
      ? "The buyer was worked out before the ads were written for them."
      : thesis.status === STATUS.UNSET
        ? "The angles were written and no buyer thesis was ever recorded."
        : "The angles were recorded BEFORE the buyer thesis they are supposed to attack.",
    evidence: { thesis_at: thesis.at || null, angles_at: angles.at || null },
  });
}

/**
 * ⚠️ HOW MUCH OF THE STRATEGY WAS ACTUALLY DECIDED. Informational rather than pass/fail:
 * a conversation that stopped at the budget legitimately has nine unset fields, and
 * failing that would only teach the eval to hate short conversations.
 */
function checkCoverage(doc) {
  const names = Object.keys(FIELDS);
  const decided = names.filter((n) => fieldStatus(doc, n) !== STATUS.UNSET);
  return finding({
    name: "strategy_coverage",
    passed: true,
    severity: "info",
    reason: `${decided.length} of ${names.length} decisions on record.`,
    evidence: {
      decided,
      unset: names.filter((n) => fieldStatus(doc, n) === STATUS.UNSET),
    },
  });
}

/**
 * Grade one campaign's strategy document.
 *
 * @param {Object|null} doc  readStrategy / readStrategyWithLegacy output
 * @returns {{findings: Array, summary: Object}}
 */
export function auditStrategy(doc) {
  if (!doc) {
    return {
      findings: [finding({
        name: "strategy_exists",
        passed: false,
        severity: "critical",
        reason: "No strategy document at all — nothing this campaign rests on was recorded anywhere.",
      })],
      summary: { total: 1, passed: 0, critical_failures: 1 },
    };
  }

  const findings = [
    checkOwnerDecisions(doc),
    checkNothingStale(doc),
    checkObjectiveReasoned(doc),
    checkAnglesDistinct(doc),
    checkBuyerBeforeAngles(doc),
    checkCoverage(doc),
  ];

  return {
    findings,
    summary: {
      total: findings.length,
      passed: findings.filter((f) => f.passed).length,
      critical_failures: findings.filter((f) => !f.passed && f.severity === "critical").length,
    },
  };
}
