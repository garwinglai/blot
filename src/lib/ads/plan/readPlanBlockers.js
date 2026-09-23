/**
 * What has to be fixed before this campaign spends, and what it was built without.
 *
 * ⚠️ BLOT HAS BEEN WRITING THESE ALL ALONG AND NO SURFACE EVER SHOWED THEM. `fix_before_launch`
 * and `still_open` are recorded on the commitment at build, the strategy prompt tells Blot they
 * are "what they act on, so be specific and concrete in both", and the analyzer reads them back
 * later to check what the campaign launched without. Live plans carry three real blockers and
 * two open questions each, none of which the owner could see. The most actionable content on the
 * page was the only content with no component.
 *
 * ⚠️ THE TWO ARE DIFFERENT ASKS AND MUST NOT BE MERGED. A blocker is broken and costs money the
 * moment the campaign runs; an open question is something only the owner knows, which would
 * change the plan rather than repair it. One is a fix list, the other is a request.
 *
 * Pure.
 */

const text = (v) => (typeof v === "string" && v.trim() ? v.trim() : null);

/**
 * @param {Object} planData
 * @returns {{blockers: Array, openQuestions: Array}|null} null when there is neither
 */
export function readPlanBlockers(planData) {
  /**
   * ⚠️ THE RAW COMMITMENT, NOT `readCommitment`. That reader returns null unless a positive goal
   * cost per result was committed, which is right for the goal block and wrong here: a broken
   * landing page is broken whether or not anyone priced a result, and routing through it would
   * hide every blocker on exactly the plans least able to afford one.
   */
  const c = planData?.commitment && typeof planData.commitment === "object" ? planData.commitment : null;
  const raw = Array.isArray(c?.fix_before_launch) ? c.fix_before_launch : [];
  const open = Array.isArray(c?.still_open) ? c.still_open : [];

  // Both halves are required: a problem with no fix is a complaint, and a fix with no problem
  // is an instruction nobody can weigh.
  const blockers = raw
    .map((b) => ({ problem: text(b?.problem), fix: text(b?.fix) }))
    .filter((b) => b.problem && b.fix);

  const openQuestions = open
    .map((q) => ({ missing: text(q?.missing), changes: text(q?.changes), send: text(q?.send) }))
    .filter((q) => q.missing && q.changes);

  if (!blockers.length && !openQuestions.length) return null;
  return { blockers, openQuestions };
}
