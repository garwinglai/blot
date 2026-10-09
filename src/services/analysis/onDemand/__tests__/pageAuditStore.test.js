/**
 * The shared page-analysis store — the one place landing_page_audits is read and written.
 *
 * Three surfaces depend on it now (the panel, the campaign build, the chat re-read tool), so the
 * things pinned here are the ones whose failure would be silent: a reuse that quietly answers a
 * different question, a URL comparison strict enough to charge twice for one page, and a stored
 * read whose pictures outlive the row that pointed at them.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const auditMock = vi.fn();
const deleteShotsMock = vi.fn();

const scrapeMock = vi.fn();

vi.mock("../auditLandingPage", () => ({ auditLandingPage: (...a) => auditMock(...a) }));
vi.mock("../pageShots", () => ({ deletePageShots: (...a) => deleteShotsMock(...a) }));
vi.mock("../landingPage", async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, scrapeLandingPage: (...a) => scrapeMock(...a) };
});

const { pageKey, findRecentAudit, storeAudit, resolvePageAudit, typicalOrder, AUDIT_REUSE_WINDOW_MS } =
  await import("../pageAuditStore");

/** A supabase double whose select chain resolves to `rows` and whose insert resolves to `inserted`. */
function fakeDb({ rows = [], insertError = null, inserted = { id: "row-1" } } = {}) {
  const calls = { insert: null, filters: {} };
  const selectChain = {
    eq(col, val) { calls.filters[col] = val; return this; },
    gte(col, val) { calls.filters[col] = val; return this; },
    order() { return this; },
    limit() { return Promise.resolve({ data: rows, error: null }); },
  };
  return {
    calls,
    from() {
      return {
        select: () => selectChain,
        insert(payload) {
          calls.insert = payload;
          return {
            select: () => ({
              single: () => Promise.resolve(
                insertError ? { data: null, error: insertError } : { data: inserted, error: null },
              ),
            }),
          };
        },
      };
    },
  };
}

const row = (over = {}) => ({
  id: "row-1",
  url: "https://shop.com/serum",
  product_id: null,
  status: "ok",
  findings: [],
  created_at: new Date().toISOString(),
  ...over,
});

beforeEach(() => {
  auditMock.mockReset();
  deleteShotsMock.mockReset();
  scrapeMock.mockReset();
  auditMock.mockResolvedValue({ status: "ok", url: "https://shop.com/serum", findings: [], working: [] });
  // Default: the page still reads the same as when it was stored.
  scrapeMock.mockResolvedValue({ markdown: "Glow Serum $48", content_hash: "hash-v1" });
});

describe("pageKey — one page, however it was typed", () => {
  it("treats www, the scheme, a trailing slash and the case as the same page", () => {
    const k = pageKey("https://shop.com/serum");
    expect(pageKey("http://www.SHOP.com/serum/")).toBe(k);
    expect(pageKey("shop.com/serum")).toBe(k);
  });

  // Meta staples these onto practically every ad link. Left in, one product page reads as a dozen.
  it("ignores the parameters that say who sent the visitor", () => {
    expect(pageKey("https://shop.com/serum?utm_source=fb&fbclid=abc")).toBe(pageKey("https://shop.com/serum"));
  });

  // ?variant= genuinely changes what a visitor lands on — collapsing those would hide a real
  // ad-to-page mismatch behind a reused read of a different product.
  it("keeps the parameters that change what the visitor sees", () => {
    expect(pageKey("https://shop.com/serum?variant=30ml")).not.toBe(pageKey("https://shop.com/serum"));
  });

  it("does not confuse two different pages on one host", () => {
    expect(pageKey("https://shop.com/serum")).not.toBe(pageKey("https://shop.com/moisturizer"));
  });
});

describe("findRecentAudit — what may stand in for a fresh read", () => {
  it("matches a stored read of the same page typed differently", async () => {
    const db = fakeDb({ rows: [row({ url: "https://www.shop.com/serum/" })] });
    const found = await findRecentAudit({ supabase: db, userId: "u1", url: "shop.com/serum" });
    expect(found?.id).toBe("row-1");
  });

  it("ignores a read of a different page", async () => {
    const db = fakeDb({ rows: [row({ url: "https://shop.com/moisturizer" })] });
    expect(await findRecentAudit({ supabase: db, userId: "u1", url: "https://shop.com/serum" })).toBeNull();
  });

  // A dead or unreachable row records a MOMENT, not the page. Reusing one would keep telling an
  // owner their link is broken for a week after they fixed it.
  it("only ever considers reads that succeeded", async () => {
    const db = fakeDb({ rows: [] });
    await findRecentAudit({ supabase: db, userId: "u1", url: "https://shop.com/serum" });
    expect(db.calls.filters.status).toBe("ok");
    expect(db.calls.filters.user_id).toBe("u1");
  });

  // The owner marked a fix to the page done: reads from before it describe a page that is gone.
  it("moves the cutoff up to the owner's fix, but never past the reuse window", async () => {
    const fixed = new Date(Date.now() - 86400000).toISOString();
    const db = fakeDb({ rows: [] });
    await findRecentAudit({ supabase: db, userId: "u1", url: "https://shop.com/serum", notBefore: fixed });
    expect(db.calls.filters.created_at).toBe(fixed);

    const old = fakeDb({ rows: [] });
    await findRecentAudit({ supabase: old, userId: "u1", url: "https://shop.com/serum", notBefore: "2020-01-01T00:00:00.000Z" });
    expect(Date.parse(old.calls.filters.created_at)).toBeGreaterThan(Date.now() - AUDIT_REUSE_WINDOW_MS - 5000);
  });

  /**
   * The reuse that would be wrong rather than merely thin: two products sharing a destination.
   * Product A's read carries a price check against product A, and handing it to a campaign selling
   * product B states a contradiction about something this campaign is not selling.
   */
  it("refuses a read grounded on a DIFFERENT product", async () => {
    const db = fakeDb({ rows: [row({ product_id: "prod-a" })] });
    const found = await findRecentAudit({ supabase: db, userId: "u1", url: "https://shop.com/serum", productId: "prod-b" });
    expect(found).toBeNull();
  });

  it("accepts the same product", async () => {
    const db = fakeDb({ rows: [row({ product_id: "prod-a" })] });
    const found = await findRecentAudit({ supabase: db, userId: "u1", url: "https://shop.com/serum", productId: "prod-a" });
    expect(found?.id).toBe("row-1");
  });

  // A read with no product simply never made the match check. That is thinner than a fresh read,
  // not wrong — and blocking it would mean re-reading the same page for every campaign.
  it("stays permissive when either side names no product", async () => {
    const noProductRow = fakeDb({ rows: [row({ product_id: null })] });
    expect(await findRecentAudit({ supabase: noProductRow, userId: "u1", url: "https://shop.com/serum", productId: "prod-b" })).toBeTruthy();

    const noProductAsk = fakeDb({ rows: [row({ product_id: "prod-a" })] });
    expect(await findRecentAudit({ supabase: noProductAsk, userId: "u1", url: "https://shop.com/serum" })).toBeTruthy();
  });

  it("bounds the window it looks back over", async () => {
    const db = fakeDb({ rows: [] });
    await findRecentAudit({ supabase: db, userId: "u1", url: "https://shop.com/serum" });
    const cutoff = Date.parse(db.calls.filters.created_at);
    expect(Date.now() - cutoff).toBeGreaterThan(AUDIT_REUSE_WINDOW_MS - 5000);
    expect(Date.now() - cutoff).toBeLessThan(AUDIT_REUSE_WINDOW_MS + 5000);
  });

  it("answers null without a session rather than throwing", async () => {
    expect(await findRecentAudit({ supabase: null, userId: null, url: "https://shop.com" })).toBeNull();
  });
});

describe("storeAudit", () => {
  it("files a Shopify id as no product at all, rather than pointing at somebody else's row", async () => {
    const db = fakeDb();
    await storeAudit({ supabase: db, userId: "u1", audit: { url: "https://shop.com", status: "ok" }, productId: "8123456789012" });
    expect(db.calls.insert.product_id).toBeNull();
  });

  it("keeps a real UUID", async () => {
    const db = fakeDb();
    const id = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
    await storeAudit({ supabase: db, userId: "u1", audit: { url: "https://shop.com", status: "ok" }, productId: id });
    expect(db.calls.insert.product_id).toBe(id);
  });

  /**
   * ⚠️ THE PRUNE WALKS ROWS. Pictures uploaded against a row that was never written are pictures
   * nothing will ever reference and no prune can ever find, so the sweep has to happen here.
   */
  it("sweeps the page's pictures when the row could not be written", async () => {
    const db = fakeDb({ insertError: { message: "boom" } });
    const shots = { mobile: { path: "u1/a.jpg" } };
    const stored = await storeAudit({ supabase: db, userId: "u1", audit: { url: "https://shop.com", status: "ok", shot_paths: shots } });
    expect(stored).toBeNull();
    expect(deleteShotsMock).toHaveBeenCalledWith([shots], { supabase: db });
  });
});

describe("resolvePageAudit — reuse it or read it, and say which", () => {
  it("hands back the stored read without paying for another", async () => {
    const db = fakeDb({ rows: [row({ content_hash: "hash-v1" })] });
    const { reused, row: got } = await resolvePageAudit({ supabase: db, userId: "u1", url: "https://shop.com/serum" });
    expect(reused).toBe(true);
    expect(got.id).toBe("row-1");
    expect(auditMock).not.toHaveBeenCalled();
  });

  it("reads and stores when nothing recent exists", async () => {
    const db = fakeDb({ rows: [] });
    const { reused, row: got } = await resolvePageAudit({ supabase: db, userId: "u1", url: "https://shop.com/serum" });
    expect(reused).toBe(false);
    expect(auditMock).toHaveBeenCalledTimes(1);
    expect(got.id).toBe("row-1");
  });

  /**
   * A re-read the owner ASKED for has to re-measure. The speed cache holds a reading for 24 hours,
   * so reusing it would hand back the number from before the fix they just made and tell them
   * their work did nothing.
   */
  it("forces a fresh look AND a fresh measurement when reuse is off", async () => {
    const db = fakeDb({ rows: [row()] });
    await resolvePageAudit({ supabase: db, userId: "u1", url: "https://shop.com/serum", reuse: false });
    expect(auditMock).toHaveBeenCalledTimes(1);
    expect(auditMock.mock.calls[0][0].forceFresh).toBe(true);
  });

  // `{ supabase: null }` is truthy, so an object of nulls reads as "yes, store the pictures" and
  // sends the upload at a client that isn't there.
  it("hands the read no storage target at all when there is nowhere to store", async () => {
    await resolvePageAudit({ supabase: null, userId: null, url: "https://shop.com/serum" });
    expect(auditMock.mock.calls[0][0].storage).toBeNull();
  });
});

describe("typicalOrder — a number with its provenance attached", () => {
  it("says when it came from real orders", () => {
    expect(typicalOrder(9900, "shopify_basket")).toMatch(/\$99\.00.*real paid orders/i);
  });
  it("says when the owner typed it", () => {
    expect(typicalOrder(9900, "user_manual")).toMatch(/entered themselves/i);
  });
  it("claims nothing it cannot back", () => {
    expect(typicalOrder(9900, "guess")).toBe("$99.00");
    expect(typicalOrder(null)).toBeNull();
  });
});

/**
 * ⚠️ THERE IS NO FRESHNESS PROBE, AND THIS PINS WHY SO IT IS NOT REBUILT. A cheap text-only
 * re-scrape comparing `content_hash` against the stored row was written here to turn "has the page
 * changed?" into a fact. Measured live on nomohaus.com 2026-08-29: two IDENTICAL full scrapes of an
 * unchanged page hash DIFFERENTLY (same length, different bytes) because a third-party embed loaded
 * in one run and returned "ERR_BLOCKED_BY_CLIENT" in the other. The probe therefore reported
 * "changed" on every build, reuse never happened, and every build paid for a full vision read.
 */
describe("reuse does not re-fetch the page to check it", () => {
  it("hands back a stored read without a second network call of any kind", async () => {
    const db = fakeDb({ rows: [row({ content_hash: "hash-v1" })] });
    const r = await resolvePageAudit({ supabase: db, userId: "u1", url: "https://shop.com/serum" });
    expect(r.reused).toBe(true);
    expect(scrapeMock).not.toHaveBeenCalled();
    expect(auditMock).not.toHaveBeenCalled();
  });

  // Kept in the shape so callers branch consistently, but never claimed: nothing verifies freshness.
  it("claims no freshness it did not check", async () => {
    const db = fakeDb({ rows: [row({ content_hash: "hash-v1" })] });
    const r = await resolvePageAudit({ supabase: db, userId: "u1", url: "https://shop.com/serum" });
    expect(r.unchanged).toBeNull();
    expect(r.changedSince).toBe(false);
  });
});
