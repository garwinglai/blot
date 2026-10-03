/**
 * What the indicator's header says. Pure.
 *
 * ⚠️ THE HEADER IS WHAT THE TURN IS DOING, NOT WHAT IT IS DOING RIGHT NOW. It used to be
 * whatever label arrived last, so a three-minute ads turn ended up headed "Checking the
 * ads hold up..." — the name of a two-second validation — while the work being waited on
 * had scrolled into the list underneath it. The rows answer "right now" and keep moving;
 * this answers "what is Blot doing", and a step that knows its own answer holds it still
 * for the whole turn.
 *
 * The order is the order of how much each source really knows:
 *   headline   the server named this turn's work up front (campaign steps). Never moves.
 *   step       a real label for what is running now.
 *   FIRST_STEP the turn has just been sent and the server has not spoken yet.
 *   cycled     filler, so a blank wait is not a blank screen.
 */

/** The first thing the server says on every turn, shown from the moment a message is sent. */
export const FIRST_STEP = "Reading your message...";

export function headerPhrase({
  headline = null, step = null, hasPipeline = false,
  cycling = false, heardFromServer = false, cycledPhrase = null,
} = {}) {
  if (headline) return headline;
  if (hasPipeline) return step || "Building your plan";
  if (step) return step;
  if (cycling && !heardFromServer) return FIRST_STEP;
  return cycledPhrase || "Pondering...";
}

/** The row for the time Blot spends reasoning between tools, on a turn whose header names the work. */
export const REASONING_ROW = "Thinking it through...";

/**
 * What a step is called in the list under the header. Pure.
 *
 * ⚠️ THE HEADLINE IS NOT A ROW. The server re-sends the turn's resting status between
 * tools (see chatStreamUnified), and that sentence is the headline. Listed as is, the
 * live row repeated the header word for word (live 2026-10-02: "Going over what's
 * missing..." on top and again as the spinning row), so the title read as just the
 * newest step instead of the one job the turn is doing.
 */
export function rowLabel(step, headline = null) {
  return step && headline && step === headline ? REASONING_ROW : step;
}
