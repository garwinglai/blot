/**
 * Is there anything to ask this account about their pixel RIGHT NOW?
 *
 * ⚠️ THE CARD RENDERS NOTHING WHEN THERE IS NOTHING TO MAP, SO ASKING BLINDLY
 * PRODUCES PROSE POINTING AT AN INVISIBLE CARD. Live 2026-08-26: an owner who had
 * never connected Meta was told four times in sixteen minutes to "go through the
 * pixel mapping card above". There was no card, no pixel, and no integration row
 * at all. He could not answer, so the prompt's "if they leave it unanswered, point
 * them back to the card" rule fired again on every turn. He never launched.
 *
 * So the decision moved OUT of the prompt and into here. The tool asks this one
 * question and renders a card in exactly one of the answers.
 *
 * Reads the same volume cache and the same mappingState as pixelMappingGate, so
 * what Blot asks for and what the build enforces can never disagree.
 */

import { getPixelVolumes } from "@/services/meta/pixelVolumeCache";
import { rowsForUser, pickPixelId, owningRow } from "./pixelIntegrationRows";
import { eventsFromVolumes, findStoredMap, mappingState, unmappedEvents } from "./pixelEventMap";

/** Opens the Integrations panel. Rendered as a button in chat. */
export const CONNECT_META_LINK = "/panel/integrations";

/**
 * @returns {Promise<{ state, pixel_id?, pending? }>} state is one of:
 *   "meta_not_connected" — no Meta account linked. Nothing to ask; offer the link.
 *   "nothing_to_map"     — connected, and every event that fired is already
 *                          self-evident, already answered, or already declined.
 *   "needs_mapping"      — connected, and `pending` events fired that only the
 *                          owner can explain. The ONLY state that shows a card.
 */
export async function resolvePixelMappingNeed({ supabase, userId, accessToken }) {
  if (!supabase || !userId) return { state: "meta_not_connected" };

  /**
   * ## ⚠️ THE ROWS DECIDE WHETHER META IS CONNECTED. THE TOKEN DOES NOT.
   *
   * This used to return "meta_not_connected" whenever the CALLER had no access token,
   * before looking at anything. But a caller has no token in a case that is the opposite
   * of disconnected: an owner with SEVERAL ad accounts, where `resolveAdAccount` rightly
   * refuses to guess which one and therefore hands back no integration and no token.
   *
   * Live 2026-09-12 an owner with two connected accounts was told "your Meta account
   * isn't connected yet" with a link to connect it, in the middle of a budget
   * conversation. The same false sentence the goal beat had already been fixed for, by a
   * different route — ambiguity read as absence.
   *
   * With rows present and no token there is simply nothing to ask about yet: the account
   * question is answered elsewhere, and the pixel card belongs to a specific account.
   * "nothing_to_map" is the honest state, and it is the one state that says nothing at
   * all — which is exactly right for a question that is not Blot's to raise here.
   */
  const { data: rows } = await rowsForUser(supabase, userId, "id, access_token, metadata");
  if (!rows?.length) return { state: "meta_not_connected" };
  if (!accessToken && !rows.some((r) => r?.access_token)) return { state: "meta_not_connected" };

  const pixelId = pickPixelId(rows);
  const owning = owningRow(rows, pixelId);
  if (!pixelId || !owning) return { state: "nothing_to_map" };

  const volumes = await getPixelVolumes({
    supabase,
    integrationId: owning.id,
    accessToken: owning.access_token || accessToken,
    pixelId,
    metadata: owning.metadata,
  });

  /**
   * ⚠️ EMPTY IS UNKNOWN, NOT "FIRED NOTHING" — getPixelVolumes returns the stale
   * cache (often null) when the read fails. Fail QUIET: a card we cannot populate
   * is the invisible card again, and a pixel we could not measure is a different
   * problem than one whose events are ambiguous.
   */
  if (!volumes || !Object.keys(volumes).length) return { state: "nothing_to_map", pixel_id: pixelId };

  const events = eventsFromVolumes(volumes);
  const stored = findStoredMap(rows, pixelId);
  if (mappingState(stored, pixelId, events) !== "unresolved") {
    return { state: "nothing_to_map", pixel_id: pixelId };
  }

  return {
    state: "needs_mapping",
    pixel_id: pixelId,
    // Count only. The cache keys events canonically ("LEADTRYFREE"), and showing
    // Blot that spelling invites it to repeat it back at the user; the card loads
    // Meta's real names itself.
    pending: unmappedEvents(stored, pixelId, events).length,
  };
}
