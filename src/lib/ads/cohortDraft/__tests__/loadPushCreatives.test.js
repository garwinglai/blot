import { describe, it, expect, vi, beforeEach } from "vitest";

// buildPushRows has its own tests; here it is mocked to isolate the gate logic and the
// return shape. resolveAssetMedia is mocked so no storage call is made.
vi.mock("../pushRows", () => ({
  buildPushRows: vi.fn(),
  pushAssetIds: vi.fn(() => ["asset-1"]),
}));
vi.mock("@/services/assets/resolveAssetUrls", () => ({
  resolveAssetMedia: vi.fn(async () => ({ "asset-1": { url: "https://cdn/1.jpg" } })),
}));
// deriveStatus is driven by a test flag so "complete" never couples to the field set.
vi.mock("../cohortDraftShape", async (orig) => {
  const actual = await orig();
  return { ...actual, deriveStatus: (c) => c.__status || "incomplete" };
});

import { loadPushCreatives } from "../loadPushCreatives";
import { fakeDraftDb } from "./fakeDraftDb";
import { buildPushRows } from "../pushRows";

/** The store, holding `creatives` for plan "p", with a plan read that returns no plan_data. */
function mockSupabase(creatives) {
  const db = fakeDraftDb({
    drafts: creatives?.length ? [{ plan_id: "p", user_id: "u", creatives }] : [],
    other: () => ({ select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }) }) }),
  });
  return { ...db, from: db.from, _calls: { get writes() { return db.writes.length; } } };
}

describe("loadPushCreatives", () => {
  beforeEach(() => vi.clearAllMocks());

  it("422s when no creatives are drafted", async () => {
    const res = await loadPushCreatives({ supabase: mockSupabase([]), userId: "u", planId: "p" });
    expect(res).toMatchObject({ ok: false, httpStatus: 422 });
    expect(buildPushRows).not.toHaveBeenCalled();
  });

  it("422s with incomplete ad indices when a draft ad isn't complete", async () => {
    const creatives = [
      { ad_index: 0, __status: "complete" },
      { ad_index: 1, __status: "incomplete" },
    ];
    const res = await loadPushCreatives({ supabase: mockSupabase(creatives), userId: "u", planId: "p" });
    expect(res).toMatchObject({ ok: false, httpStatus: 422, incomplete_ad_indices: [1] });
    expect(buildPushRows).not.toHaveBeenCalled();
  });

  it("422s when no ad comes out (nothing has a picture)", async () => {
    buildPushRows.mockReturnValue({ experiments: [{ id: "angle:a" }], generatedAds: [] });
    const res = await loadPushCreatives({ supabase: mockSupabase([{ ad_index: 0, __status: "complete" }]), userId: "u", planId: "p" });
    expect(res).toMatchObject({ ok: false, httpStatus: 422 });
  });

  it("500s (does not throw) when building the rows throws", async () => {
    buildPushRows.mockImplementation(() => { throw new Error("bad draft"); });
    const res = await loadPushCreatives({ supabase: mockSupabase([{ ad_index: 0, __status: "complete" }]), userId: "u", planId: "p" });
    expect(res).toMatchObject({ ok: false, httpStatus: 500 });
    expect(res.error).toMatch(/bad draft/);
  });

  // The launch photocopy is gone: preparing a launch must never write anything.
  it("returns the drafts and the push rows, and writes nothing", async () => {
    const rows = { experiments: [{ id: "angle:a" }], generatedAds: [{ id: "ad:0" }, { id: "ad:1" }] };
    buildPushRows.mockReturnValue(rows);
    const creatives = [
      { ad_index: 0, __status: "complete" },
      { ad_index: 1, __status: "complete" },
    ];
    const supabase = mockSupabase(creatives);
    const res = await loadPushCreatives({ supabase, userId: "u", planId: "p" });
    expect(res).toMatchObject({ ok: true, httpStatus: 200, ...rows });
    expect(res.creatives).toEqual(creatives);
    // Each ad's own row id, so the launch records which version every Meta ad shows.
    expect(Object.keys(res.creativeIds)).toEqual(["0", "1"]);
    expect(buildPushRows).toHaveBeenCalledWith({
      creatives, planData: null, mediaById: { "asset-1": { url: "https://cdn/1.jpg" } },
    });
    expect(supabase._calls.writes).toBe(0);
  });
});
