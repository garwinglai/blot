import { describe, it, expect, vi } from "vitest";
import { recordOutcome } from "../recordOutcome";

function createMockClient(pendingOutcomes = [], postMetrics = null) {
  const updateFn = vi.fn().mockReturnValue({
    eq: vi.fn().mockResolvedValue({ error: null }),
  });

  return {
    from: vi.fn().mockImplementation((table) => {
      if (table === "decision_log") {
        return {
          select: () => ({
            eq: () => ({
              is: () => ({
                lt: () => ({ data: pendingOutcomes, error: null }),
              }),
            }),
          }),
          update: updateFn,
        };
      }
      if (table === "campaign_metrics_daily") {
        return {
          select: () => ({
            eq: function () { return this; },
            order: () => ({
              limit: () => ({
                maybeSingle: () => ({ data: postMetrics, error: null }),
              }),
            }),
          }),
        };
      }
      return { select: () => ({ eq: () => ({ data: [], error: null }) }) };
    }),
    _updateFn: updateFn,
  };
}

describe("recordOutcome", () => {
  it("does nothing when no pending outcomes exist", async () => {
    const client = createMockClient([], null);
    await recordOutcome(client, "user1");
    // No update should be called
    expect(client._updateFn).not.toHaveBeenCalled();
  });

  it("skips entries with no post-metrics available", async () => {
    const pending = [{ id: "dl1", campaign_id: "c1", pre_metrics: { roas: 1.5 } }];
    const client = createMockClient(pending, null);
    await recordOutcome(client, "user1");
    expect(client._updateFn).not.toHaveBeenCalled();
  });

  it("records improved outcome when ROAS increases >10%", async () => {
    const pending = [{ id: "dl1", campaign_id: "c1", pre_metrics: { roas: 1.5, spend_cents: 5000, conversions: 10 } }];
    const postMetrics = { roas: 2.0, spend_cents: 5000, conversions: 15 };
    const client = createMockClient(pending, postMetrics);
    await recordOutcome(client, "user1");
    expect(client._updateFn).toHaveBeenCalled();
  });

  it("records declined outcome when ROAS decreases >10%", async () => {
    const pending = [{ id: "dl1", campaign_id: "c1", pre_metrics: { roas: 2.0, spend_cents: 5000, conversions: 10 } }];
    const postMetrics = { roas: 1.0, spend_cents: 5000, conversions: 5 };
    const client = createMockClient(pending, postMetrics);
    await recordOutcome(client, "user1");
    expect(client._updateFn).toHaveBeenCalled();
  });
});
