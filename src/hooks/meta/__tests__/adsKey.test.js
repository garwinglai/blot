import { describe, it, expect, vi } from "vitest";

// The hook body needs React; only the key logic is under test, so preload is stubbed.
vi.mock("swr", () => ({ default: () => ({}), preload: vi.fn() }));

const load = async () => import("../useMetaAds");

describe("the Meta ads SWR key", () => {
  it("does not fetch when the caller asked for a campaign and has none yet", async () => {
    const { preloadMetaAds } = await load();
    const { preload } = await import("swr");
    preload.mockClear();
    preloadMetaAds({ campaignId: null, datePreset: "last_7d" });
    // ⚠️ /api/ads/meta/ads with no scope returns EVERY ad in the ad account.
    // That is what made the header read "2 of 9 ads in review" on a 2-ad campaign.
    expect(preload).not.toHaveBeenCalled();
  });

  it("does not fetch for an ad set that isn't chosen yet", async () => {
    const { preloadMetaAds } = await load();
    const { preload } = await import("swr");
    preload.mockClear();
    preloadMetaAds({ adsetId: undefined });
    expect(preload).not.toHaveBeenCalled();
  });

  it("scopes to the campaign when it has one", async () => {
    const { preloadMetaAds } = await load();
    const { preload } = await import("swr");
    preload.mockClear();
    preloadMetaAds({ campaignId: "120250456995750214" });
    expect(preload).toHaveBeenCalledWith(
      expect.stringContaining("campaignId=120250456995750214"),
      expect.any(Function),
    );
  });

  it("still allows an account-wide read when no scope key is passed at all", async () => {
    const { preloadMetaAds } = await load();
    const { preload } = await import("swr");
    preload.mockClear();
    preloadMetaAds({ datePreset: "last_7d" });
    expect(preload).toHaveBeenCalled();
  });
});
