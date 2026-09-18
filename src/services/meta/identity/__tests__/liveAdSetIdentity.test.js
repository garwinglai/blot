import { describe, it, expect, vi, beforeEach } from "vitest";

const request = vi.fn();
vi.mock("@/services/integrations/meta", () => ({
  createMetaClient: () => ({ request: (...a) => request(...a) }),
}));

const { fetchLiveAdSetIdentity } = await import("../liveAdSetIdentity");

beforeEach(() => {
  request.mockReset();
});

const ad = (creative) => ({ id: "ad_1", creative });

describe("fetchLiveAdSetIdentity", () => {
  it("reads the Page and Instagram the ad set's ads already run under", async () => {
    request.mockResolvedValue({
      data: [ad({ object_story_spec: { page_id: "page_9" }, instagram_actor_id: "ig_9" })],
    });
    expect(await fetchLiveAdSetIdentity("TOKEN", "adset_1")).toEqual({
      pageId: "page_9",
      instagramUserId: "ig_9",
    });
  });

  // Our own builders write instagram_user_id onto the spec; Meta echoes it back
  // as instagram_actor_id. Either shape has to be understood.
  it("falls back to the spec's instagram_user_id", async () => {
    request.mockResolvedValue({
      data: [ad({ object_story_spec: { page_id: "page_9", instagram_user_id: "ig_spec" } })],
    });
    const found = await fetchLiveAdSetIdentity("TOKEN", "adset_1");
    expect(found.instagramUserId).toBe("ig_spec");
  });

  it("skips ads whose creative names no Page", async () => {
    request.mockResolvedValue({
      data: [
        ad({ asset_feed_spec: { bodies: [] } }),
        ad(null),
        ad({ object_story_spec: { page_id: "page_9" }, instagram_actor_id: "ig_9" }),
      ],
    });
    const found = await fetchLiveAdSetIdentity("TOKEN", "adset_1");
    expect(found.pageId).toBe("page_9");
  });

  it("reports a Page with no Instagram rather than nothing at all", async () => {
    request.mockResolvedValue({ data: [ad({ object_story_spec: { page_id: "page_9" } })] });
    expect(await fetchLiveAdSetIdentity("TOKEN", "adset_1")).toEqual({
      pageId: "page_9",
      instagramUserId: null,
    });
  });

  it("returns nulls for an ad set with no ads yet, so the caller falls back", async () => {
    request.mockResolvedValue({ data: [] });
    expect(await fetchLiveAdSetIdentity("TOKEN", "adset_1")).toEqual({
      pageId: null,
      instagramUserId: null,
    });
  });

  // A failed read must never read as "this ad set has no Page" — that would send
  // the refresh to the account default, which is the bug this closes.
  it("returns nulls when the read fails", async () => {
    request.mockRejectedValue(new Error("rate limited"));
    expect(await fetchLiveAdSetIdentity("TOKEN", "adset_1")).toEqual({
      pageId: null,
      instagramUserId: null,
    });
  });

  it("coerces numeric ids to strings so comparisons hold", async () => {
    request.mockResolvedValue({
      data: [ad({ object_story_spec: { page_id: 77 }, instagram_actor_id: 88 })],
    });
    expect(await fetchLiveAdSetIdentity("TOKEN", "adset_1")).toEqual({
      pageId: "77",
      instagramUserId: "88",
    });
  });

  it("asks for two creative fields and no insights", async () => {
    request.mockResolvedValue({ data: [] });
    await fetchLiveAdSetIdentity("TOKEN", "adset_1");
    expect(request).toHaveBeenCalledWith("/adset_1/ads", {
      params: { fields: "creative{object_story_spec,instagram_actor_id}", limit: "25" },
    });
  });

  it("needs both a token and an ad set before it calls Meta", async () => {
    expect(await fetchLiveAdSetIdentity(null, "adset_1")).toEqual({ pageId: null, instagramUserId: null });
    expect(await fetchLiveAdSetIdentity("TOKEN", null)).toEqual({ pageId: null, instagramUserId: null });
    expect(request).not.toHaveBeenCalled();
  });
});
