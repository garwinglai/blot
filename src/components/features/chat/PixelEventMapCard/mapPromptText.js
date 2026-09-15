import { NOT_A_CONVERSION } from "@/lib/ads/pixel/pixelEventMap";
import { labelForTarget } from "./eventTargets";

/**
 * The follow-up message the card sends back so Blot resumes with the answer.
 *
 * It states the answer, not "done". The conversation has to carry what was
 * decided or the next turn reads as a non-sequitur to the owner scrolling back.
 * And it names the events it covers: the card only asks about unnamed ones, and "none
 * of my events are conversions" read as the whole pixel, standard Leads included.
 */
export function buildMapConfirmText({ ignore, entries, needed }) {
  if (ignore) return "Skip the pixel event mapping for now.";

  const named = needed.filter((e) => entries[e.name] && entries[e.name] !== NOT_A_CONVERSION);
  const clicks = needed.filter((e) => entries[e.name] === NOT_A_CONVERSION);

  const list = (events) => events.map((e) => e.name).join(", ");
  const justClicks = (events) => `${list(events)} ${events.length === 1 ? "is" : "are"} just ${events.length === 1 ? "a click or a view" : "clicks or views"}, not a conversion.`;

  if (!named.length) {
    // The important case, and the one Blot must not paper over.
    return `I mapped the pixel events you asked about. ${justClicks(clicks)}`;
  }

  const lines = named.map((e) => `${e.name} = ${labelForTarget(entries[e.name])}`).join("; ");
  return `I mapped the pixel events you asked about: ${lines}.${clicks.length ? ` ${justClicks(clicks)}` : ""}`;
}
