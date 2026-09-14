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
 * ⚠️ An unordered select is not a stable order. Postgres can rewrite a row to
 * a new heap position on update, so `rows[0]` or a bare `.find()` can return a
 * different row on different requests once anything touches the table. With
 * pixel data duplicated across rows, a read and a write can silently land on
 * different ones. Ordering by `created_at` fixes it: unlike `updated_at` or
 * heap order, it never changes.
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
 * ⚠️ Not simply "the first row that names one" — the oldest row can belong to
 * a different business than the one running live campaigns, so picking by
 * row age can point the card at the wrong pixel entirely.
 *
 * A pixel someone has recently measured is a pixel in play: the volume cache only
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
 * ⚠️ A row that already holds answers for this pixel wins over every other
 * candidate, so an edit lands on top of the previous answer instead of leaving
 * two copies on two rows. Reads don't depend on this choice (see
 * findStoredMap) — this only keeps the write tidy.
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
