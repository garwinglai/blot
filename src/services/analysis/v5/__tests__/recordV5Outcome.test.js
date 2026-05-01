import { describe, it, expect, vi } from "vitest";
import { recordV5Outcome } from "../recordV5Outcome";

const eightDaysAgo = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000).toISOString();
const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

function makeAdmin({ actions = [], postMetric = null }) {
  const updates = [];
  return {
    _updates: updates,
    from(table) {
      if (table === "lifecycle_actions") {
        const builder = {
          select() { return builder; },
          eq() { return builder; },
          not() { return builder; },
          async then(resolve) { resolve({ data: actions, error: null }); },
          update(payload) {
            return {
              eq(_col, id) {
                updates.push({ id, payload });
                return Promise.resolve({ error: null });
              },
            };
          },
        };
        return builder;
      }
      if (table === "campaign_metrics_daily") {
        const builder = {
          select() { return builder },
          eq() { return builder },
          order() { return builder },
          limit() { return builder },
          async maybeSingle() { return { data: postMetric, error: null }; },
        };
        return builder;
      }
      return {};
    },
  };
}

describe("recordV5Outcome — funnel-stage-aware verdict (master §12, §15)", () => {
  it("returns empty when no executed actions exist", async () => {
    const admin = makeAdmin({ actions: [] });
    const result = await recordV5Outcome(admin, "u");
    expect(result).toEqual([]);
  });

  it("does NOT record outcome before action-type window elapses", async () => {
    const admin = makeAdmin({
      actions: [{
        id: "a1", campaign_id: "c", action_type: "creative_rotation",
        executed_at: oneDayAgo,
        signal_data: { finding_stable_id: "v5f_x", branch_id: "hook_failure", pre_metric_value: 15, expected_band: { low_pct: 25, high_pct: 35 } },
      }],
      postMetric: { date: "2026-05-01", hook_rate_pct: 22 },
    });
    const result = await recordV5Outcome(admin, "u");
    // creative_rotation reEvaluateAtDays = [3, 5, 7] → 1 day too early
    expect(result).toEqual([]);
    expect(admin._updates).toEqual([]);
  });

  it("records 'improved' when stage rate climbs back into band", async () => {
    const admin = makeAdmin({
      actions: [{
        id: "a1", campaign_id: "c", action_type: "creative_rotation",
        executed_at: eightDaysAgo,
        signal_data: { finding_stable_id: "v5f_x", branch_id: "hook_failure", pre_metric_value: 15, expected_band: { low_pct: 25, high_pct: 35 } },
      }],
      postMetric: { date: "2026-05-01", hook_rate_pct: 28 },
    });
    const result = await recordV5Outcome(admin, "u");
    expect(result).toHaveLength(1);
    expect(result[0].verdict).toBe("improved");
    expect(admin._updates[0].payload.signal_data.outcome.verdict).toBe("improved");
  });

  it("records 'declined' when stage rate falls further below band", async () => {
    const admin = makeAdmin({
      actions: [{
        id: "a1", campaign_id: "c", action_type: "creative_rotation",
        executed_at: eightDaysAgo,
        signal_data: { finding_stable_id: "v5f_x", branch_id: "hook_failure", pre_metric_value: 15, expected_band: { low_pct: 25, high_pct: 35 } },
      }],
      postMetric: { date: "2026-05-01", hook_rate_pct: 8 },
    });
    const result = await recordV5Outcome(admin, "u");
    expect(result[0].verdict).toBe("declined");
  });

  it("uses correct rate_key per branch (lp_failure → lpv_per_click_pct)", async () => {
    const admin = makeAdmin({
      actions: [{
        id: "a1", campaign_id: "c", action_type: "lp_change",
        executed_at: eightDaysAgo,
        signal_data: { finding_stable_id: "v5f_x", branch_id: "lp_failure", pre_metric_value: 60, expected_band: { low_pct: 80, high_pct: 92 } },
      }],
      postMetric: { date: "2026-05-01", lpv_per_click_pct: 85 },
    });
    const result = await recordV5Outcome(admin, "u");
    expect(result[0].rate_key).toBe("lpv_per_click_pct");
    expect(result[0].verdict).toBe("improved");
  });

  it("skips actions that already have an outcome recorded", async () => {
    const admin = makeAdmin({
      actions: [{
        id: "a1", campaign_id: "c", action_type: "creative_rotation",
        executed_at: eightDaysAgo,
        signal_data: { finding_stable_id: "v5f_x", branch_id: "hook_failure", outcome: { verdict: "improved" } },
      }],
    });
    const result = await recordV5Outcome(admin, "u");
    expect(result).toEqual([]);
  });
});
