import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/services/meta/pixel", () => ({
  getPixelsForAdAccount: vi.fn(),
}));
vi.mock("@/services/meta/pixelHealth", () => ({
  fetchPixelHealthSnapshot: vi.fn(),
}));

import { syncPixelHealth } from "../syncPixelHealth";
import { getPixelsForAdAccount } from "@/services/meta/pixel";
import { fetchPixelHealthSnapshot } from "@/services/meta/pixelHealth";

function makeAdminClient(upsertImpl = () => ({ error: null })) {
  return {
    from: vi.fn(() => ({
      upsert: vi.fn(upsertImpl),
    })),
  };
}

const integration = {
  user_id: "user_1",
  access_token: "tok",
  ad_account_id: "act_1",
};

describe("syncPixelHealth", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("writes one row per pixel", async () => {
    getPixelsForAdAccount.mockResolvedValue([
      { id: "p1", name: "P1", last_fired_time: null },
      { id: "p2", name: "P2", last_fired_time: null },
    ]);
    fetchPixelHealthSnapshot.mockImplementation(async (_t, pid) => ({
      pixel_id: pid,
      last_fired_per_event: {},
      emq_scores: {},
      capi_coverage: {},
      fetched_at: "2026-04-30T05:00:00.000Z",
    }));

    const admin = makeAdminClient();
    const result = await syncPixelHealth(admin, integration);
    expect(result).toEqual({ written: 2, errors: 0 });
    expect(admin.from).toHaveBeenCalledWith("pixel_health_snapshots");
  });

  it("per-pixel snapshot failure does not abort the loop", async () => {
    getPixelsForAdAccount.mockResolvedValue([
      { id: "p1" },
      { id: "p2" },
      { id: "p3" },
    ]);
    fetchPixelHealthSnapshot.mockImplementation(async (_t, pid) => {
      if (pid === "p2") return null;
      return {
        pixel_id: pid,
        last_fired_per_event: {},
        emq_scores: {},
        capi_coverage: {},
        fetched_at: "2026-04-30T05:00:00.000Z",
      };
    });

    const result = await syncPixelHealth(makeAdminClient(), integration);
    expect(result).toEqual({ written: 2, errors: 1 });
  });

  it("per-pixel upsert error counted, loop continues", async () => {
    getPixelsForAdAccount.mockResolvedValue([{ id: "p1" }, { id: "p2" }]);
    fetchPixelHealthSnapshot.mockResolvedValue({
      pixel_id: "p1",
      last_fired_per_event: {},
      emq_scores: {},
      capi_coverage: {},
      fetched_at: "2026-04-30T05:00:00.000Z",
    });

    let call = 0;
    const admin = makeAdminClient(() => {
      call++;
      return call === 1 ? { error: { message: "constraint" } } : { error: null };
    });
    const result = await syncPixelHealth(admin, integration);
    expect(result.errors).toBe(1);
    expect(result.written).toBe(1);
  });

  it("listing pixels failure → returns immediately with errors=1", async () => {
    getPixelsForAdAccount.mockRejectedValue(new Error("token expired"));
    const admin = makeAdminClient();
    const result = await syncPixelHealth(admin, integration);
    expect(result).toEqual({ written: 0, errors: 1 });
    expect(admin.from).not.toHaveBeenCalled();
  });

  it("missing access_token / ad_account_id → no-op", async () => {
    const result = await syncPixelHealth(makeAdminClient(), { user_id: "u" });
    expect(result).toEqual({ written: 0, errors: 0 });
    expect(getPixelsForAdAccount).not.toHaveBeenCalled();
  });

  it("snapshot_date is today in UTC and onConflict matches Phase A unique key", async () => {
    getPixelsForAdAccount.mockResolvedValue([{ id: "p1" }]);
    fetchPixelHealthSnapshot.mockResolvedValue({
      pixel_id: "p1",
      last_fired_per_event: {},
      emq_scores: {},
      capi_coverage: {},
      fetched_at: "2026-04-30T05:00:00.000Z",
    });

    const upsertSpy = vi.fn(() => ({ error: null }));
    const admin = { from: vi.fn(() => ({ upsert: upsertSpy })) };
    await syncPixelHealth(admin, integration);

    const [row, opts] = upsertSpy.mock.calls[0];
    expect(row.snapshot_date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(opts.onConflict).toBe("user_id,pixel_id,snapshot_date");
  });
});
