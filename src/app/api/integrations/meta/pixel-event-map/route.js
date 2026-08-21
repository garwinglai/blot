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
import { getPixelEventNames } from "@/services/meta/pixelStats";


/**
 * The integration row that owns a pixel — resolved the SAME way by both handlers.
 *
 * ⚠️ AN UNORDERED SELECT IS NOT A STABLE ORDER. Postgres rewrites a row at a new
 * heap position every time it is updated, so `rows[0]` and a bare `.find()` return
 * different rows on different requests once anything touches the table. This
 * account genuinely has two rows carrying the same pixel (one per granted ad
 * account, plus a duplicate), so the read could load its state from one row while
 * the save wrote to another — the answer stored fine and the card still showed
 * "unmapped", with nothing logged anywhere.
 *
 * Ordering by `created_at` fixes it because, unlike `updated_at` or heap order, it
 * never changes.
 */
function rowsForUser(supabase, userId, columns) {
  return supabase
    .from("user_integrations")
    .select(columns)
    .eq("user_id", userId)
    .eq("platform", "meta")
    .eq("is_active", true)
    // `id` breaks the tie: rows granted in one OAuth call share a created_at to
    // the microsecond, so created_at alone still leaves their order to the heap.
    .order("created_at", { ascending: true })
    .order("id", { ascending: true });
}

/**
 * WHICH pixel the card should ask about.
 *
 * ⚠️ NOT "THE FIRST ROW THAT NAMES ONE". This account has four integration rows,
 * and the oldest belongs to an entirely different business — so the card opened
 * asking about that pixel's events while every live campaign runs on another. The
 * owner would have answered a real questionnaire about the wrong pixel, saved it,
 * and seen nothing change.
 *
 * A pixel someone has recently MEASURED is a pixel in play: the volume cache only
 * fills for a pixel a plan or an analysis actually asked about. That is a far
 * better signal of "the one that matters" than row age, and it needs no context
 * threaded in from the caller.
 */
function pickPixelId(rows) {
  const measured = (rows || [])
    .map((r) => r.metadata?.pixel_event_volumes_meta)
    .filter((m) => m?.pixel_id && m.fetched_at)
    .sort((a, b) => Date.parse(b.fetched_at) - Date.parse(a.fetched_at))[0];
  if (measured) return measured.pixel_id;
  return (rows || []).find((r) => r.metadata?.pixel_id)?.metadata?.pixel_id || null;
}

/**
 * The row to store this pixel's answers on.
 *
 * ⚠️ A ROW THAT ALREADY HOLDS ANSWERS FOR THIS PIXEL WINS EVERYTHING ELSE, so an
 * edit lands on top of the previous answer instead of leaving two copies on two
 * rows for the reader to choose between. Reads no longer depend on this choice at
 * all (see findStoredMap) — this only keeps the write tidy.
 */
function owningRow(rows, pixelId) {
  const list = rows || [];
  return (
    list.find((r) => r.metadata?.pixel_event_map?.pixel_id === pixelId)
    || list.find((r) => r.metadata?.pixel_id === pixelId)
    || list.find((r) => r.metadata?.pixel_event_volumes_meta?.pixel_id === pixelId)
    || list[0]
    || null
  );
}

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
     * ⚠️ VALIDATED SERVER-SIDE, NOT JUST IN THE CARD. An unrecognised target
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

    const { data: rows } = await rowsForUser(supabase, user.id, "access_token, metadata");
    // Pick the pixel first, then resolve it to the SAME row the POST will write to.
    const pixelId = pickPixelId(rows);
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
