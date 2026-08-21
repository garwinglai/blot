import { describe, it, expect, vi, beforeEach } from "vitest";

const breakdown = vi.fn();
vi.mock("@/services/meta/pixelStats", () => ({ getPixelEventBreakdown: (...a) => breakdown(...a) }));
const { getPixelVolumes, isStale, PIXEL_VOLUME_TTL_MS } = await import("../pixelVolumeCache");

const NOW = Date.parse("2026-08-21T12:00:00Z");
/**
 * ⚠️ `at` DEFAULTS TO THE REAL CLOCK ON PURPOSE. This used to stamp `fetched_at`
 * relative to the fixed NOW above while getPixelVolumes checks staleness against
 * Date.now(), so the "cache is fresh" case only passed during the six real hours
 * either side of that timestamp — it started failing on its own the afternoon it
 * was written. The staleness tests below pass NOW explicitly because they also
 * pass NOW to isStale; anything going through getPixelVolumes must use real time.
 */
const fresh = (pixelId = "px1", at = Date.now()) => ({
  pixel_event_volumes_28d: { PURCHASE: 40 },
  pixel_event_volumes_meta: { pixel_id: pixelId, fetched_at: new Date(at - 1000).toISOString() },
});

/**
 * `rowNow` is what the row holds AT WRITE TIME, which is deliberately separate
 * from the `metadata` snapshot the caller passes in — the gap between those two
 * is the bug this module had, so the fake has to be able to represent it.
 */
function fakeSupabase(rowNow = undefined) {
  const captured = {};
  return {
    captured,
    from: () => ({
      select: () => ({
        eq: () => ({ maybeSingle: async () => ({ data: rowNow === undefined ? null : { metadata: rowNow } }) }),
      }),
      update: (payload) => {
        captured.payload = payload;
        return { eq: (col, val) => { captured.eq = [col, val]; return { error: null }; } };
      },
    }),
  };
}

const call = (over = {}) => getPixelVolumes({
  supabase: fakeSupabase(), integrationId: "int1", accessToken: "tok", pixelId: "px1", metadata: {}, ...over,
});

/**
 * ⚠️ mockClear, NOT mockReset. With vi.fn().mockReset() in beforeEach, vitest
 * (2.1) surfaces an error thrown by a later mockImplementation as the TEST's own
 * failure — even when the code under test catches it and returns normally. The
 * "survives a thrown fetch" case below failed with the very error it proves is
 * swallowed. Clear the calls, set an explicit default, leave reset alone.
 */
beforeEach(() => {
  breakdown.mockClear();
  breakdown.mockImplementation(async () => ({}));
});

describe("staleness", () => {
  it("is stale when nothing was ever cached", () => {
    expect(isStale({}, "px1", NOW)).toBe(true);
  });

  it("is fresh inside the TTL", () => {
    expect(isStale(fresh("px1", NOW), "px1", NOW)).toBe(false);
  });

  it("goes stale past the TTL", () => {
    expect(isStale(fresh("px1", NOW), "px1", NOW + PIXEL_VOLUME_TTL_MS + 1)).toBe(true);
  });

  /**
   * ⚠️ COUNTS FOR ANOTHER PIXEL ARE NOT STALE, THEY ARE WRONG. Without this the
   * user switches pixels and keeps planning against the old one's history.
   */
  it("is stale when the counts belong to a different pixel", () => {
    expect(isStale(fresh("px_old", NOW), "px1", NOW)).toBe(true);
  });
});

describe("fetching and caching", () => {
  it("fetches and writes both the counts and their provenance", async () => {
    breakdown.mockResolvedValue({ PURCHASE: 12, PAGEVIEW: 900 });
    const supabase = fakeSupabase();
    const out = await call({ supabase });
    expect(out).toEqual({ PURCHASE: 12, PAGEVIEW: 900 });
    expect(supabase.captured.payload.metadata.pixel_event_volumes_28d).toEqual({ PURCHASE: 12, PAGEVIEW: 900 });
    expect(supabase.captured.payload.metadata.pixel_event_volumes_meta.pixel_id).toBe("px1");
    expect(supabase.captured.eq).toEqual(["id", "int1"]);
  });

  it("keeps the rest of the metadata", async () => {
    breakdown.mockResolvedValue({ PURCHASE: 1 });
    const supabase = fakeSupabase({ page_id: "pg1", pixel_id: "px1" });
    await call({ supabase, metadata: { page_id: "pg1", pixel_id: "px1" } });
    expect(supabase.captured.payload.metadata.page_id).toBe("pg1");
  });

  /**
   * ⚠️ THE OWNER'S PIXEL MAPPING USED TO DISAPPEAR HERE, SILENTLY.
   *
   * `metadata` is a SNAPSHOT the caller took, and by the time a plan build or an
   * analysis reaches this write it can be a whole chat turn old. This update
   * replaces the entire jsonb column, so writing from that stale copy deleted
   * every key added in between — and the key most likely to be added in between
   * is `pixel_event_map`, saved seconds earlier by the mapping card. It came back
   * as "unmapped" with nothing logged anywhere, indistinguishable from an owner
   * who never filled it in.
   */
  it("does not delete a key written after the caller took its snapshot", async () => {
    breakdown.mockResolvedValue({ PURCHASE: 1 });
    const snapshotTakenEarlier = { page_id: "pg1", pixel_id: "px1" };
    const rowRightNow = { ...snapshotTakenEarlier, pixel_event_map: { pixel_id: "px1", entries: { "Lead | Try Free": "NOT_A_CONVERSION" } } };
    const supabase = fakeSupabase(rowRightNow);
    await call({ supabase, metadata: snapshotTakenEarlier });
    expect(supabase.captured.payload.metadata.pixel_event_map).toEqual(rowRightNow.pixel_event_map);
    expect(supabase.captured.payload.metadata.pixel_event_volumes_28d).toEqual({ PURCHASE: 1 });
  });

  /** A re-read that comes back empty must not wipe what the caller did hold. */
  it("falls back to the caller's snapshot when the row cannot be re-read", async () => {
    breakdown.mockResolvedValue({ PURCHASE: 1 });
    const supabase = fakeSupabase();
    await call({ supabase, metadata: { page_id: "pg1" } });
    expect(supabase.captured.payload.metadata.page_id).toBe("pg1");
  });

  it("does not re-fetch while the cache is fresh", async () => {
    const out = await call({ metadata: fresh() });
    expect(breakdown).not.toHaveBeenCalled();
    expect(out).toEqual({ PURCHASE: 40 });
  });

  /**
   * ⚠️ null IS "UNKNOWN", NOT "NOTHING FIRED". Caching it would freeze the
   * wrong answer in place for six hours and re-arm the "pixel may be
   * misconfigured" sentence this whole module exists to prevent.
   */
  it("never caches a failed read, and keeps what it had", async () => {
    breakdown.mockResolvedValue(null);
    const supabase = fakeSupabase();
    const out = await call({ supabase, metadata: { ...fresh(), pixel_event_volumes_meta: null } });
    expect(supabase.captured.payload).toBeUndefined();
    expect(out).toEqual({ PURCHASE: 40 });
  });

  it("survives a thrown fetch", async () => {
    // Throws synchronously rather than returning a rejected promise: vi.fn
    // records the rejection the instant the mock returns, which vitest flags as
    // unhandled BEFORE the awaiting try/catch can attach — the test then fails
    // with the very error the code correctly swallowed. Same catch, same path.
    breakdown.mockImplementation(() => { throw new Error("meta down"); });
    expect(await call()).toBe(null);
  });

  it("does nothing without a pixel", async () => {
    await call({ pixelId: null });
    expect(breakdown).not.toHaveBeenCalled();
  });
});
