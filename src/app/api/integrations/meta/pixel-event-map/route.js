/**
 * Save what a pixel's events MEAN.
 * POST /api/integrations/meta/pixel-event-map
 *
 * The owner is the only source for this. Blot cannot read it off the names —
 * "Lead | Try Free" fires on a button click, before any account exists — and a
 * guess here is how button clicks got reported as signups. See pixelEventMap.js.
 *
 * Body: { pixelId, entries: { [eventName]: TARGET | "NOT_A_CONVERSION" } }
 *    or { pixelId, ignore: true }
 *
 * Stored on the integration row that owns the pixel, NOT on a plan: it describes
 * the pixel, so every campaign, the review page and the analyst read one answer.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { isLegalTarget, buildStoredMap, eventsNeedingMapping, mappingState, findStoredMap } from "@/lib/ads/pixel/pixelEventMap";
// Shared with the chat tool that decides whether to show this card at all, so
// both resolve the same pixel off the same rows. See pixelIntegrationRows.js.
import { rowsForUser, pickPixelId, owningRow } from "@/lib/ads/pixel/pixelIntegrationRows";
import { defaultAdAccountRow } from "@/lib/ads/meta/defaultAdAccount";
import { getPixelEventNames } from "@/services/meta/pixelStats";

export async function POST(request) {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { pixelId, entries = null, ignore = false } = await request.json();
    if (!pixelId) {
      return NextResponse.json({ error: "pixelId is required" }, { status: 400 });
    }

    /**
     * ⚠️ Validated server-side, not just in the card. An unrecognised target
     * would be stored, read back as a real answer, and counted as volume for an
     * event nobody can push — a silent wrong number rather than a loud error.
     */
    if (!ignore) {
      if (!entries || typeof entries !== "object") {
        return NextResponse.json({ error: "entries is required unless ignoring" }, { status: 400 });
      }
      const bad = Object.entries(entries).find(([, v]) => !isLegalTarget(v));
      if (bad) {
        return NextResponse.json(
          { error: `"${bad[0]}" was mapped to "${bad[1]}", which is not a valid conversion event.` },
          { status: 400 },
        );
      }
    }

    // One integration row per granted ad account, so find the row that actually
    // holds this pixel rather than assuming the first one does.
    const { data: rows, error: fetchError } = await rowsForUser(supabase, user.id, "id, metadata");
    if (fetchError || !rows?.length) {
      return NextResponse.json({ error: "Meta integration not found" }, { status: 404 });
    }
    const owning = owningRow(rows, pixelId);

    const stored = buildStoredMap({
      pixelId,
      entries: ignore ? (findStoredMap(rows, pixelId)?.entries || {}) : entries,
      ignored: !!ignore,
      now: new Date().toISOString(),
    });

    // Re-read immediately before writing: this replaces the whole jsonb column, so
    // a snapshot taken even seconds ago can delete a cached pixel volume written in
    // between. Same reason as pixelVolumeCache — see the note there.
    const { data: current } = await supabase
      .from("user_integrations")
      .select("metadata")
      .eq("id", owning.id)
      .maybeSingle();

    const { error: writeError } = await supabase
      .from("user_integrations")
      .update({ metadata: { ...(current?.metadata || owning.metadata || {}), pixel_event_map: stored } })
      .eq("id", owning.id);

    if (writeError) {
      console.error("[pixel-event-map] write failed:", writeError.message);
      return NextResponse.json({ error: "Could not save" }, { status: 500 });
    }

    return NextResponse.json({ success: true, pixel_event_map: stored });
  } catch (err) {
    console.error("[pixel-event-map] error:", err);
    return NextResponse.json({ error: "Could not save" }, { status: 500 });
  }
}

/**
 * GET — what this pixel fires and what the owner has already said it means.
 *
 * The card loads its own data rather than riding in on the tool's JSON, matching
 * BusinessAddressChoice. Two reasons: event names and counts are far too heavy
 * to echo through tool output, and the card must show CURRENT counts when the
 * owner scrolls back to a card from earlier in the conversation.
 */
export async function GET() {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { data: rows } = await rowsForUser(supabase, user.id, "access_token, ad_account_id, metadata");
    // The default account's pixel. The card carries no chat context, and a chat that
    // picked an account also made it the default, so this matches the tool.
    const pixelId = pickPixelId(rows, defaultAdAccountRow(rows)?.ad_account_id);
    const owning = owningRow(rows, pixelId);
    if (!owning || !pixelId) {
      return NextResponse.json({ pixel_id: null, events: [], stored: null, state: "resolved" });
    }

    // null means the read FAILED, which is not the same as a pixel that fired
    // nothing. Report it as unknown so the card can stay quiet rather than
    // claiming an empty pixel.
    const events = await getPixelEventNames(owning.access_token, pixelId);
    if (!events) {
      return NextResponse.json({ pixel_id: pixelId, events: null, stored: null, state: "unknown" });
    }

    // Across every row, not just the one picked above — duplicate rows must not
    // hide an answer the owner already gave.
    const stored = findStoredMap(rows, pixelId);
    return NextResponse.json({
      pixel_id: pixelId,
      events,
      needs_mapping: eventsNeedingMapping(events),
      stored,
      state: mappingState(stored, pixelId, events),
    });
  } catch (err) {
    console.error("[pixel-event-map] read failed:", err);
    return NextResponse.json({ error: "Could not load" }, { status: 500 });
  }
}
