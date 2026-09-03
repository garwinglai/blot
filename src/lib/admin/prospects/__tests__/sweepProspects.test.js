import { describe, it, expect, vi, beforeEach } from "vitest";

const scGet = vi.fn();
const upsertProspects = vi.fn();
const countProspects = vi.fn();
const addMembers = vi.fn();

const LIST = "list-uuid-1";

vi.mock("@/services/scrapeCreators/client", () => ({ scGet: (...a) => scGet(...a) }));
vi.mock("../prospectStore", () => ({
  upsertProspects: (...a) => upsertProspects(...a),
  countProspects: (...a) => countProspects(...a),
}));
vi.mock("../listStore", () => ({ addMembers: (...a) => addMembers(...a) }));

const { sweepBatch } = await import("../sweepProspects");

const ad = (pageId, extra = {}) => ({
  page_id: pageId,
  page_name: `Biz ${pageId}`,
  snapshot: { page_categories: ["Health & Beauty"], page_like_count: 500, ...extra },
});

beforeEach(() => {
  vi.clearAllMocks();
  upsertProspects.mockResolvedValue({ added: 1 });
  countProspects.mockResolvedValue({ total: 10 });
  addMembers.mockResolvedValue(undefined);
});

describe("sweepBatch", () => {
  it("collapses repeat advertisers inside one page before upserting", async () => {
    // ⚠️ THE REAL FAILURE THIS GUARDS. One keyword page routinely carries 3 ads
    // by the same advertiser, and Postgres rejects an ON CONFLICT payload that
    // touches the same row twice ("cannot affect row a second time").
    scGet.mockResolvedValue({ searchResults: [ad("111"), ad("111"), ad("222")], cursor: null });
    await sweepBatch(LIST, {}, 1000);
    for (const [rows] of upsertProspects.mock.calls) {
      expect(new Set(rows.map((r) => r.page_id)).size).toBe(rows.length);
    }
    expect(upsertProspects.mock.calls[0][0]).toHaveLength(2);
  });

  it("moves to the next keyword when the cursor runs out", async () => {
    scGet.mockResolvedValue({ searchResults: [ad("1")], cursor: null });
    const r = await sweepBatch(LIST, {}, 1000);
    // 6 calls per batch, each exhausting its keyword.
    expect(r.state.keywordIndex).toBe(6);
    expect(r.state.cursor).toBeNull();
  });

  it("stops paging one keyword at the page cap even when a cursor remains", async () => {
    scGet.mockResolvedValue({ searchResults: [ad("1")], cursor: "more" });
    const r = await sweepBatch(LIST, {}, 1000);
    // A keyword must not swallow the whole budget: 6 calls at 6 pages each means
    // keyword 0 is exhausted and the sweep has moved on, rather than paging one
    // term forever while 59 others go untouched.
    expect(r.state.keywordIndex).toBe(1);
    expect(r.state.page).toBe(0);
  });

  it("skips a keyword the provider fails on instead of losing the sweep", async () => {
    scGet
      .mockRejectedValueOnce(new Error("HTTP 500"))
      .mockResolvedValue({ searchResults: [ad("9")], cursor: null });
    const r = await sweepBatch(LIST, {}, 1000);
    expect(r.state.keywordIndex).toBe(6); // advanced past the failure
    expect(upsertProspects).toHaveBeenCalled(); // later keywords still banked
  });

  it("reports done once the table reaches the target", async () => {
    scGet.mockResolvedValue({ searchResults: [ad("1")], cursor: null });
    countProspects.mockResolvedValue({ total: 1000 });
    expect((await sweepBatch(LIST, {}, 1000)).done).toBe(true);
  });

  it("keeps going while under target", async () => {
    scGet.mockResolvedValue({ searchResults: [ad("1")], cursor: null });
    countProspects.mockResolvedValue({ total: 999 });
    const r = await sweepBatch(LIST, {}, 1000);
    expect(r.done).toBe(false);
    expect(r.exhausted).toBe(false);
  });

  it("drops deleted pages — a deleted page can run no ads", async () => {
    scGet.mockResolvedValue({
      searchResults: [{ ...ad("1"), page_is_deleted: true }, ad("2")], cursor: null,
    });
    await sweepBatch(LIST, {}, 1000);
    expect(upsertProspects.mock.calls[0][0].map((r) => r.page_id)).toEqual(["2"]);
  });

  it("carries the free Instagram handle through, tagged with its source", async () => {
    scGet.mockResolvedValue({
      searchResults: [ad("1", { page_profile_uri: "https://www.instagram.com/_u/coolbrand" })],
      cursor: null,
    });
    await sweepBatch(LIST, {}, 1000);
    expect(upsertProspects.mock.calls[0][0][0]).toMatchObject({
      instagram_handle: "coolbrand", instagram_source: "ad_library",
    });
  });

  it("leaves the handle null for a Facebook page — the 96% case", async () => {
    scGet.mockResolvedValue({
      searchResults: [ad("1", { page_profile_uri: "https://www.facebook.com/Qureskincare/" })],
      cursor: null,
    });
    await sweepBatch(LIST, {}, 1000);
    expect(upsertProspects.mock.calls[0][0][0].instagram_handle).toBeNull();
  });

  it("marks the run exhausted when the keyword list is spent", async () => {
    scGet.mockResolvedValue({ searchResults: [ad("1")], cursor: null });
    const r = await sweepBatch(LIST, { keywordIndex: 100 }, 1000);
    expect(r.exhausted).toBe(true);
    expect(r.done).toBe(true);
    expect(scGet).not.toHaveBeenCalled();
  });

  it("adds what it found to the list it was given", async () => {
    scGet.mockResolvedValue({ searchResults: [ad("1"), ad("2")], cursor: null });
    await sweepBatch(LIST, {}, 1000);
    expect(addMembers).toHaveBeenCalledWith(LIST, expect.arrayContaining([
      expect.objectContaining({ page_id: "1" }),
    ]));
  });

  it("writes the businesses BEFORE the membership, or the foreign key fails", async () => {
    const order = [];
    upsertProspects.mockImplementation(async () => { order.push("upsert"); return { added: 1 }; });
    addMembers.mockImplementation(async () => { order.push("members"); });
    scGet.mockResolvedValue({ searchResults: [ad("1")], cursor: null });
    await sweepBatch(LIST, {}, 1000);
    expect(order.slice(0, 2)).toEqual(["upsert", "members"]);
  });

  it("refuses to sweep without a list, rather than orphaning the rows", async () => {
    await expect(sweepBatch(null, {}, 1000)).rejects.toThrow(/listId/);
    expect(scGet).not.toHaveBeenCalled();
  });
});
