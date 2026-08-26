/**
 * Which integration row, and which pixel, a pixel question is ABOUT.
 *
 * Shared by the mapping card's API route and by the chat tool that decides
 * whether to show the card at all. They must resolve the same pixel from the
 * same rows in the same order — a tool that checks pixel A while the card opens
 * on pixel B is the "answered it, still says unmapped" bug wearing a new hat.
 */

/**
 * Every active Meta row for this user, in a STABLE order.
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
export function rowsForUser(supabase, userId, columns) {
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
export function pickPixelId(rows) {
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
export function owningRow(rows, pixelId) {
  const list = rows || [];
  return (
    list.find((r) => r.metadata?.pixel_event_map?.pixel_id === pixelId)
    || list.find((r) => r.metadata?.pixel_id === pixelId)
    || list.find((r) => r.metadata?.pixel_event_volumes_meta?.pixel_id === pixelId)
    || list[0]
    || null
  );
}
