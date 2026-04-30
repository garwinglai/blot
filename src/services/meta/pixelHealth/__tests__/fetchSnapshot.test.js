import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/services/integrations/meta", () => ({
  createMetaClient: vi.fn(),
}));
vi.mock("@/services/meta/pixelStats", () => ({
  getPixelEventStats: vi.fn(),
}));

import { fetchPixelHealthSnapshot } from "../fetchSnapshot";
import { createMetaClient } from "@/services/integrations/meta";
import { getPixelEventStats } from "@/services/meta/pixelStats";

describe("fetchPixelHealthSnapshot", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns the v5 snapshot shape with what Meta exposes today", async () => {
    createMetaClient.mockReturnValue({
      request: vi.fn().mockResolvedValue({ last_fired_time: "2026-04-29T12:00:00Z" }),
    });
    getPixelEventStats.mockResolvedValue({
      events: [
        { eventType: "PURCHASE", count: 100 },
        { eventType: "ADD_TO_CART", count: 250 },
      ],
    });

    const snap = await fetchPixelHealthSnapshot("token", "pixel_1", "act_1");
    expect(snap.pixel_id).toBe("pixel_1");
    expect(snap.last_fired_per_event._global).toBe("2026-04-29T12:00:00Z");
    expect(snap.fetched_at).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  it("EMQ + CAPI fields are null per event (v1.1+ deferral)", async () => {
    createMetaClient.mockReturnValue({
      request: vi.fn().mockResolvedValue({ last_fired_time: null }),
    });
    getPixelEventStats.mockResolvedValue({
      events: [
        { eventType: "PURCHASE", count: 100 },
        { eventType: "ADD_TO_CART", count: 50 },
      ],
    });

    const snap = await fetchPixelHealthSnapshot("token", "pixel_2", "act_2");
    expect(snap.emq_scores).toEqual({ PURCHASE: null, ADD_TO_CART: null });
    expect(snap.capi_coverage).toEqual({ PURCHASE: null, ADD_TO_CART: null });
  });

  it("returns null on top-level failure (does not throw)", async () => {
    createMetaClient.mockImplementation(() => {
      throw new Error("token revoked");
    });
    getPixelEventStats.mockResolvedValue(null);

    const snap = await fetchPixelHealthSnapshot("token", "pixel_3", "act_3");
    expect(snap).toBeNull();
  });

  it("missing event stats → empty emq + capi shapes (not null)", async () => {
    createMetaClient.mockReturnValue({
      request: vi.fn().mockResolvedValue({ last_fired_time: "2026-04-29T12:00:00Z" }),
    });
    getPixelEventStats.mockResolvedValue(null);

    const snap = await fetchPixelHealthSnapshot("token", "pixel_4", "act_4");
    expect(snap.emq_scores).toEqual({});
    expect(snap.capi_coverage).toEqual({});
  });

  it("graceful handling when /{pixel_id} request fails — keeps event stats", async () => {
    createMetaClient.mockReturnValue({
      request: vi.fn().mockRejectedValue(new Error("pixel deleted")),
    });
    getPixelEventStats.mockResolvedValue({
      events: [{ eventType: "PURCHASE", count: 5 }],
    });

    const snap = await fetchPixelHealthSnapshot("token", "pixel_5", "act_5");
    expect(snap.last_fired_per_event).toEqual({});
    expect(snap.emq_scores).toEqual({ PURCHASE: null });
  });
});
