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
