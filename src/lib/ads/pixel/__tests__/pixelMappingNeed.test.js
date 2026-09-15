import { describe, it, expect, vi, beforeEach } from "vitest";

const volumes = vi.fn();
vi.mock("@/services/meta/pixelVolumeCache", () => ({ getPixelVolumes: (...a) => volumes(...a) }));
const { resolvePixelMappingNeed, CONNECT_META_LINK } = await import("../pixelMappingNeed");

/**
 * The query is `.select().eq().eq().eq().order().order()`, awaited. Every method
 * returns the same thenable so the chain length never matters to the fake.
 */
function fakeSupabase(rows) {
  const chain = new Proxy(
    { then: (res) => res({ data: rows }) },
    { get: (t, k) => (k in t ? t[k] : () => chain) },
  );
  return { from: () => chain };
}

const PIXEL = "px_live";
const row = (metadata) => ({ id: "int1", ad_account_id: "act_1", access_token: "tok", metadata });

const call = (rows, over = {}) => resolvePixelMappingNeed({
  supabase: fakeSupabase(rows), userId: "u1", accessToken: "tok", ...over,
});

beforeEach(() => {
  volumes.mockReset();
  volumes.mockResolvedValue({ PAGEVIEW: 5680, LEADTRYFREE: 30 });
});

// If this state misreports "not connected" while a live row exists, the
// prompt's nag rule tells an already-connected owner to use a card that
// renders nothing, on every turn, with no way to answer it.
describe("no Meta connection", () => {
  // A row with a live token is a connection, regardless of whether the caller
  // passed a token. The caller has no token exactly when several accounts
  // exist and none is chosen yet (resolveAdAccount refuses to guess) — that
  // must not read as disconnected. An owner with no rows at all (next test)
  // still must.
  it("does not call a live connection missing just because the caller had no token", async () => {
    const out = await call([row({ pixel_id: PIXEL })], { accessToken: null });
    expect(out.state).not.toBe("meta_not_connected");
  });

  it("reports meta_not_connected when every row is missing its token", async () => {
    const out = await call([{ id: "int1", access_token: null, metadata: {} }], { accessToken: null });
    expect(out.state).toBe("meta_not_connected");
  });

  it("reports meta_not_connected when the user has no integration row", async () => {
    expect((await call([])).state).toBe("meta_not_connected");
  });

  it("never asks Meta for volumes when nothing is connected", async () => {
    await call([], { accessToken: null });
    expect(volumes).not.toHaveBeenCalled();
  });

  it("offers a link that opens the integrations panel", () => {
    expect(CONNECT_META_LINK).toBe("/panel/integrations");
  });
});

describe("connected, but nothing worth asking", () => {
  it("stays quiet when the pixel only fires Meta's own names", async () => {
    volumes.mockResolvedValue({ PURCHASE: 40, PAGEVIEW: 900 });
    expect((await call([row({ pixel_id: PIXEL })])).state).toBe("nothing_to_map");
  });

  it("stays quiet when the owner already answered", async () => {
    const stored = { pixel_id: PIXEL, entries: { "Lead | Try Free": "NOT_A_CONVERSION" } };
    const out = await call([row({ pixel_id: PIXEL, pixel_event_map: stored })]);
    expect(out.state).toBe("nothing_to_map");
  });

  /** Declining is durable. Re-asking is how a card becomes something to click past. */
  it("stays quiet when the owner already skipped", async () => {
    const stored = { pixel_id: PIXEL, entries: {}, ignored_at: "2026-08-21T00:00:00Z" };
    const out = await call([row({ pixel_id: PIXEL, pixel_event_map: stored })]);
    expect(out.state).toBe("nothing_to_map");
  });

  it("stays quiet when there is no pixel on the account", async () => {
    expect((await call([row({ page_id: "pg1" })])).state).toBe("nothing_to_map");
  });

  /**
   * An unreadable pixel is UNKNOWN, not ambiguous. getPixelVolumes hands back the
   * stale cache (often null) on failure, and a card we cannot populate is the
   * invisible card all over again.
   */
  it("stays quiet when the volumes could not be read", async () => {
    volumes.mockResolvedValue(null);
    expect((await call([row({ pixel_id: PIXEL })])).state).toBe("nothing_to_map");
  });
});

describe("connected, with events only the owner can explain", () => {
  it("asks, and counts what is still unanswered", async () => {
    volumes.mockResolvedValue({ PAGEVIEW: 5680, LEADTRYFREE: 30, VIEWMORECHALLENGE: 3 });
    const out = await call([row({ pixel_id: PIXEL })]);
    expect(out).toEqual({ state: "needs_mapping", pixel_id: PIXEL, pending: 2 });
  });

  it("counts only the events still missing an answer", async () => {
    volumes.mockResolvedValue({ LEADTRYFREE: 30, VIEWMORECHALLENGE: 3 });
    // Stored under the pixel's REAL name; the cache keys it canonically. Both
    // spellings have to meet, or a saved answer reads as unanswered forever.
    const stored = { pixel_id: PIXEL, entries: { "Lead | Try Free": "NOT_A_CONVERSION" } };
    const out = await call([row({ pixel_id: PIXEL, pixel_event_map: stored })]);
    expect(out.pending).toBe(1);
  });

  /** Names never leave this module — the card loads Meta's real spellings itself. */
  it("returns no event names", async () => {
    const out = await call([row({ pixel_id: PIXEL })]);
    expect(Object.keys(out).sort()).toEqual(["pending", "pixel_id", "state"]);
  });
});

describe("which pixel it asks about", () => {
  // Two businesses on one login. The most recently measured pixel used to win across
  // every row, so the card could ask about the other business's pixel.
  const other = {
    id: "int2", ad_account_id: "act_other", access_token: "tok",
    metadata: {
      pixel_id: "px_other",
      pixel_event_volumes_meta: { pixel_id: "px_other", fetched_at: "2026-08-25T00:00:00Z" },
    },
  };
  const mine = row({ pixel_id: PIXEL });
  const defaultMine = { ...mine, metadata: { ...mine.metadata, is_default_ad_account: true } };

  it("asks about the account this chat is working in", async () => {
    expect((await call([other, mine], { adAccountId: "act_1" })).pixel_id).toBe(PIXEL);
  });

  it("uses the default account when the chat has not named one", async () => {
    expect((await call([other, defaultMine])).pixel_id).toBe(PIXEL);
  });

  it("reads volumes off that account's own row", async () => {
    await call([other, mine], { adAccountId: "act_1" });
    expect(volumes).toHaveBeenCalledWith(expect.objectContaining({ integrationId: "int1", pixelId: PIXEL }));
  });
});

// Rows that exist but name no ad account are not absence. A caller with no access
// token can still be connected, so this must not report "meta_not_connected".
describe("an owner whose rows name no ad account yet", () => {
  const connectedRows = [
    { id: "r1", access_token: "t1", metadata: {} },
    { id: "r2", access_token: "t2", metadata: {} },
  ];

  it("is never told to connect Meta", async () => {
    const out = await call(connectedRows, { accessToken: null });
    expect(out.state).not.toBe("meta_not_connected");
  });

  /** The pixel card belongs to a specific account, so with none chosen there is nothing to ask. */
  it("says nothing at all rather than raising a question that is not its own", async () => {
    expect((await call(connectedRows, { accessToken: null })).state).toBe("nothing_to_map");
  });

  it("still says not connected when there really are no rows", async () => {
    expect((await call([], { accessToken: null })).state).toBe("meta_not_connected");
    expect((await call(null, { accessToken: "t" })).state).toBe("meta_not_connected");
  });

  /** Rows that exist but carry no usable token are a broken connection, not a live one. */
  it("treats rows with no token at all as not connected", async () => {
    const out = await call([{ id: "r1", access_token: null, metadata: {} }], { accessToken: null });
    expect(out.state).toBe("meta_not_connected");
  });
});
