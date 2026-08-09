/**
 * Which button the owner pressed on a report card, and what that obliges Blot to do.
 *
 * A recommendation card carries two affordances — "Ask Blot" and "Next" — and they mean opposite
 * things. Both send the same item id, so before this the route handed Blot one directive for both
 * and it split the difference: it explained the item, then offered to do it. Observed live on a
 * "read my landing page before you relaunch" task, where pressing Ask Blot produced a paragraph
 * ending in "want me to open it and give you that read now?" — a whole turn spent asking
 * permission to look at a web page the owner had just asked about.
 *
 * The line between them is NOT act-versus-explain. It is what needs consent:
 *
 *   - Reading a page, pulling a breakdown, looking at what is running — no consent. Just do it,
 *     on the turn they clicked, and come back with what you found.
 *   - Spending money or changing a live campaign — always consent, on either button. The approval
 *     card is that consent, and nothing reaches Meta without it.
 *
 * So "Next" does not skip the human-in-the-loop gate. It skips the turn spent re-selling a move
 * the owner already accepted by clicking, and goes straight to the card where they approve it.
 */

export const FOCUS_INTENTS = ["explain", "proceed"];

/** Narrow an untrusted request value to a known intent, or null. */
export function parseFocusIntent(value) {
  return FOCUS_INTENTS.includes(value) ? value : null;
}

/**
 * The directive appended to a FOCUSED CHECK block.
 *
 * Returns "" for an unknown intent, which leaves the block's existing wording in charge — the
 * older behaviour, and the safe half, since it never reaches for a tool on its own.
 */
export function focusIntentLine(intent) {
  if (intent === "explain") {
    return (
      "THEY PRESSED \"Ask Blot\", which means: why is this on my report? Answer that now, in full,"
      + " in this reply. If answering it properly means going and looking at something — opening the"
      + " landing page, pulling the breakdowns, checking what is running — DO IT on this turn and"
      + " come back with what you found. Never offer to look and then wait to be told yes: they said"
      + " yes by pressing the button. Finish by telling them what you would do about it.\n"
    );
  }
  if (intent === "proceed") {
    return (
      "THEY PRESSED \"Next\", which means: I am ready, let's get on with it. Do the next real step"
      + " now, this turn, and bring back a result rather than a plan to produce one. Ask only for"
      + " what you genuinely cannot proceed without: a number only they know, or their go-ahead on"
      + " something that spends money or changes a live campaign. Do not re-explain the item they"
      + " just clicked.\n"
    );
  }
  return "";
}
