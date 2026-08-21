import { NOT_A_CONVERSION } from "@/lib/ads/pixel/pixelEventMap";
import { labelForTarget } from "./eventTargets";

/**
 * The follow-up message the card sends back so Blot resumes with the answer.
 *
 * ⚠️ IT STATES THE ANSWER, NOT "done". Blot re-reads the pixel from context
 * anyway, but the conversation has to carry what was decided or the next turn
 * reads as a non-sequitur to the owner scrolling back. It also gives Blot the
 * one thing it must not infer for itself.
 */
export function buildMapConfirmText({ ignore, entries, needed }) {
  if (ignore) return "Skip the pixel event mapping for now.";

  const named = needed.filter((e) => entries[e.name] && entries[e.name] !== NOT_A_CONVERSION);
  const clicks = needed.filter((e) => entries[e.name] === NOT_A_CONVERSION);

  if (!named.length) {
    // The important case, and the one Blot must not paper over.
    return "I mapped my pixel events. None of them are real conversions, they all fire on clicks or views.";
  }

  const lines = named.map((e) => `${e.name} = ${labelForTarget(entries[e.name])}`).join("; ");
  const tail = clicks.length ? ` The other ${clicks.length} are just clicks or views.` : "";
  return `I mapped my pixel events: ${lines}.${tail}`;
}
