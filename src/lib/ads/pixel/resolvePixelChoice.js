/**
 * WHICH pixel Blot reads from, and what to say when that is not decided.
 *
 * ## ⚠️ "I CAN'T SEE YOUR PIXEL" WAS NEVER TRUE. IT MEANT "NOBODY PINNED ONE."
 *
 * The goal beat read exactly one place — `integration.metadata.pixel_id`, the pixel a
 * PLAN pinned at build time. An owner who has never finished a build has no pinned
 * pixel, so a perfectly readable account with three live pixels on it produced a null,
 * and null rendered as "I can't see your pixel, so I'm going on what you sell".
 *
 * The owner reported it twice, and it is the worst sentence available on that turn:
 * the goal beat is where they find out whether this thing can look anything up, and it
 * opens by being wrong about their own account.
 *
 * Absence and ambiguity are DIFFERENT FACTS and they need different sentences:
 *
 *   not_connected  no Meta at all              say so, offer to connect, carry on asking
 *   none           connected, nothing assigned  say so — this one really is blind
 *   read           one pixel, or one pinned     just read it, say nothing about choosing
 *   choose         several, none pinned         NAME THEM and ask which
 *
 * ⚠️ ONE PIXEL IS NOT A CHOICE. Asking "which of your 1 pixels" is the interrogation
 * this beat exists to avoid; with one candidate the answer is already decided and Blot
 * should simply read it.
 *
 * ⚠️ THE LISTING COSTS A GRAPH CALL, SO IT ONLY RUNS WHEN IT CAN CHANGE THE ANSWER —
 * a pinned pixel short-circuits before any network work. Pixels assigned to an ad
 * account are also only the ones ASSIGNED to it; a pixel owned by the business and never
 * assigned stays invisible, permanently, and no wider lookup exists
 * (see [[project_pixel_discovery_and_events]]). So "none" means none we are allowed to
 * see, and the copy must not promise otherwise.
 */

import { rowsForUser, pickPixelId } from "./pixelIntegrationRows";
import { computePixelStatus } from "@/services/meta/pixel";

export const PIXEL_STATE = {
  NOT_CONNECTED: "not_connected",
  NONE: "none",
  READ: "read",
  CHOOSE: "choose",
};

/**
 * How long since it last fired, in plain words.
 *
 * ⚠️ THIS IS THE WHOLE POINT OF SHOWING THE LIST. "Pixel A / Pixel B / Pixel C" is not a
 * question anyone can answer; "one fired an hour ago, two have been silent since March"
 * answers it for them. A picker that does not carry the deciding fact is a form field.
 */
export function describePixel(p, now = Date.now()) {
  const status = computePixelStatus(p?.last_fired_time || null);
  if (!p?.last_fired_time) return { ...p, status, recency: "never fired" };
  const days = Math.floor((now - Date.parse(p.last_fired_time)) / 86400000);
  const recency = days <= 0 ? "fired today"
    : days === 1 ? "fired yesterday"
      : days < 30 ? `last fired ${days} days ago`
        : `last fired ${Math.floor(days / 30)} months ago`;
  return { ...p, status, recency };
}

/**
 * Rank the candidates so the owner reads the live one first.
 *
 * Most recently fired wins. A pixel that has never fired sorts last however new it is —
 * it has no data to read, which is the only thing being asked about here.
 */
export function rankPixels(pixels) {
  return [...(pixels || [])].sort((a, b) => {
    const ta = a?.last_fired_time ? Date.parse(a.last_fired_time) : -1;
    const tb = b?.last_fired_time ? Date.parse(b.last_fired_time) : -1;
    return tb - ta;
  });
}

/**
 * Which pixel to read, or the choice to put to the owner.
 *
 * @param {object}   args.integration   the resolved Meta row, or null
 * @param {function} args.listPixels    (accessToken, adAccountId) => [{id, name, last_fired_time}]
 * @param {object[]} [args.rows]        every active Meta row, for the pinned lookup
 * @returns {Promise<{state, pixelId?, pixels?, pinned?}>}
 */
export async function resolvePixelChoice({ integration, rows = null, listPixels, now = Date.now() }) {
  if (!integration?.access_token) return { state: PIXEL_STATE.NOT_CONNECTED };

  /**
   * ⚠️ ACROSS EVERY ROW, NOT THIS ONE'S METADATA. The multi-account model is one row PER
   * AD ACCOUNT, and `pickPixelId` prefers a pixel somebody has actually MEASURED over
   * whichever row happens to be first — row age picked a different business's pixel once
   * already (see pixelIntegrationRows).
   */
  const pinned = pickPixelId(rows && rows.length ? rows : [integration]);
  if (pinned) return { state: PIXEL_STATE.READ, pixelId: pinned, pinned: true };

  let found = [];
  try {
    found = await listPixels(integration.access_token, integration.ad_account_id) || [];
  } catch {
    /**
     * ⚠️ A FAILED LOOKUP IS NOT AN EMPTY ACCOUNT. Returning `none` here would put the
     * original false sentence back in Blot's mouth by a different route, so a listing
     * that threw reports as unknown and the caller says it could not check.
     */
    return { state: PIXEL_STATE.NONE, unreadable: true, pixels: [] };
  }

  const ranked = rankPixels(found).map((p) => describePixel(p, now));
  if (ranked.length === 0) return { state: PIXEL_STATE.NONE, pixels: [] };
  // One candidate is not a choice — read it and say nothing about picking.
  if (ranked.length === 1) {
    return { state: PIXEL_STATE.READ, pixelId: ranked[0].id, pinned: false, pixels: ranked };
  }
  return { state: PIXEL_STATE.CHOOSE, pixels: ranked };
}

/**
 * The same resolution, from a user id — loads the rows itself.
 *
 * Kept separate so the pure decision above stays testable with no database at all.
 */
export async function resolvePixelChoiceForUser({ supabase, userId, integration, listPixels, now }) {
  let rows = null;
  if (supabase && userId) {
    /**
     * ⚠️ try/catch, NOT `.catch()`. A PostgREST builder is a THENABLE, not a Promise — it
     * implements `then` and nothing else — so `.catch()` on it is undefined and throws a
     * TypeError that reads nothing like a database problem. Every other call site in the
     * repo awaits it bare; this one must too.
     */
    try {
      const { data } = await rowsForUser(supabase, userId, "id, metadata");
      rows = data || null;
    } catch { rows = null; }
  }
  return resolvePixelChoice({ integration, rows, listPixels, now });
}
