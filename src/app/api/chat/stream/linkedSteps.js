/**
 * The directive that carries a LINKED move whole into chat.
 *
 * ⚠️ The report promises something this function has to keep. A linked move renders as one
 * card saying "both steps go together", and the owner presses Next on it — but the focused-
 * recommendation lookup loads exactly one row. Without the siblings, Blot would run the
 * single step it was handed, report the job done, and leave the campaign in the half-applied
 * state the grouping exists to prevent: the starved ad set paused and its budget not moved,
 * which is strictly worse than having done nothing at all.
 *
 * Extracted from route.js so the text can be tested directly. The model half of this path is
 * the model's; the contract that it is HANDED every step, in order, with the finished ones
 * marked, is code and is asserted in __tests__/linkedSteps.test.js.
 */

/** A step's exact change, else its title, falling back to the raw verb when the model gave none. */
function stepTitle(step) {
  // The exact change the analysis decided for this step, when it wrote one.
  return step?.proposed_value?.summary || step?.signal_data?.title || step?.action_type || "step";
}

/** "kill_adset on adset 123" — what the step does and to what. */
function stepTarget(step) {
  return `${step.action_type} on ${step.entity_type}${step.entity_id ? ` ${step.entity_id}` : ""}`;
}

/**
 * Build the linked-move preamble for the [FOCUSED RECOMMENDATION] block.
 *
 * @param {Array} groupSteps members of the group, ALREADY sorted into execution order.
 *   Fewer than 2 returns "" — a group of one is not a group, and the caller falls back to
 *   the ordinary single-move directive rather than announcing a sequence of one.
 * @returns {string} the directive text, or "" when there is nothing linked to say.
 */
export function buildLinkedStepsDirective(groupSteps = []) {
  if (!Array.isArray(groupSteps) || groupSteps.length < 2) return "";
  const lines = groupSteps.map((s, i) => {
    // ⚠️ Already-executed steps are listed, not hidden. An owner can come back to finish a
    // partly-done group, and a step omitted from the list is a step Blot may cheerfully run
    // a second time — a second live change to a real ad account.
    const done = s.status === "executed" ? " — ALREADY DONE, do not re-run it" : "";
    return `  ${i + 1}. ${stepTitle(s)} (${stepTarget(s)})${done}`;
  });
  return (
    `This is a LINKED move: ${groupSteps.length} steps that are ONE decision, and doing only part of it `
    + `leaves the campaign WORSE than doing none of it. Work them in this order, and say up front that `
    + `they go together:\n${lines.join("\n")}\n`
    + `⚠️ Never stop after one step and present the job as finished. If the owner wants only part of it, `
    + `tell them plainly what that leaves them with and let them choose with their eyes open.\n`
  );
}

/**
 * Order a group for execution and pull the clicked row in with its siblings.
 *
 * Sorted by `priority_rank` because that is the order Blot ranked them in and the order the
 * card lists them in — the owner reads "1. pause, 2. move the budget" and chat must not
 * silently do it the other way round.
 *
 * @param {object} rec      the recommendation the owner clicked
 * @param {Array}  siblings other rows from the same campaign (any group, or none)
 */
export function collectGroupSteps(rec, siblings = []) {
  const groupId = rec?.signal_data?.group_id;
  if (!groupId) return [];
  return (siblings || [])
    .filter((s) => s?.signal_data?.group_id === groupId)
    .concat([rec])
    .sort((a, b) => (a.priority_rank ?? Infinity) - (b.priority_rank ?? Infinity));
}
