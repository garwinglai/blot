/**
 * Is there anything to ask this account about their pixel right now?
 *
 * ⚠️ The card renders nothing when there is nothing to map, so a prompt that
 * asks blindly can point at an invisible card. This resolves the question
 * once here so the prompt only ever renders a card on "needs_mapping".
 *
 * Reads the same volume cache and the same mappingState as pixelMappingGate,
 * so what Blot asks for and what the build enforces can never disagree.
 */

import { getPixelVolumes } from "@/services/meta/pixelVolumeCache";
import { accountRowFor } from "@/lib/ads/meta/defaultAdAccount";
import { rowsForUser, pickPixelId } from "./pixelIntegrationRows";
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
export async function resolvePixelMappingNeed({ supabase, userId, accessToken, adAccountId = null }) {
  if (!supabase || !userId) return { state: "meta_not_connected" };

  /**
   * ⚠️ The rows decide whether Meta is connected, not the caller's token. A
   * caller has no token in a case that is the opposite of disconnected: an
   * owner with several ad accounts, where `resolveAdAccount` rightly refuses
   * to guess which one and hands back no integration and no token. With rows
   * present and no token there is simply nothing to ask about yet — the
   * account question is answered elsewhere, and the pixel card belongs to a
   * specific account, so "nothing_to_map" (not "meta_not_connected") is honest.
   */
  const { data: rows } = await rowsForUser(supabase, userId, "id, ad_account_id, access_token, metadata");
  if (!rows?.length) return { state: "meta_not_connected" };
  if (!accessToken && !rows.some((r) => r?.access_token)) return { state: "meta_not_connected" };

  // The pixel of the account this chat is working in, never another account's.
  const owning = accountRowFor(rows, adAccountId);
  const pixelId = pickPixelId(rows, owning?.ad_account_id);
  if (!pixelId || !owning) return { state: "nothing_to_map" };

  const volumes = await getPixelVolumes({
    supabase,
    integrationId: owning.id,
    accessToken: owning.access_token || accessToken,
    pixelId,
    metadata: owning.metadata,
  });

  /**
   * ⚠️ Empty is unknown, not "fired nothing" — getPixelVolumes returns the
   * stale cache (often null) when the read fails. Fail quiet: a card we
   * cannot populate is the invisible card again.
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
