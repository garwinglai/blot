import { describe, it, expect } from "vitest";
import { evaluate, branchId } from "../observabilityFailure";

const PLAN = { id: "plan-1", version: 1, plan_data: { source_inputs_snapshot: { pixel_id: "px_1" } } };
const NOW = new Date("2026-05-01T00:00:00Z").getTime();
const goodPixel = { snapshot_date: "2026-04-30", emq_scores: { PageView: 6, AddToCart: 6, Purchase: 7 } };

describe("observabilityFailure branch — master §5 + §10", () => {
  it("exports branchId", () => expect(branchId).toBe("observability_failure"));

  it("does NOT fire when pixel snapshot fresh + EMQ above floors", () => {
    expect(evaluate({ plan: PLAN, pixelHealth: goodPixel, now: NOW })).toBeNull();
  });

  it("FIRES critical when no pixel snapshot at all", () => {
    const r = evaluate({ plan: PLAN, pixelHealth: null, now: NOW });
    expect(r.severity).toBe("critical");
    expect(r.signal_data.failures).toContain("no_pixel_snapshot");
  });

  it("FIRES warn when snapshot stale (>14d)", () => {
    const r = evaluate({ plan: PLAN, pixelHealth: { ...goodPixel, snapshot_date: "2026-04-01" }, now: NOW });
    expect(r.severity).toBe("warn");
    expect(r.signal_data.failures).toContain("pixel_snapshot_stale");
  });

  it("FIRES warn when EMQ Purchase below 6", () => {
    const r = evaluate({ plan: PLAN, pixelHealth: { ...goodPixel, emq_scores: { PageView: 6, AddToCart: 6, Purchase: 5 } }, now: NOW });
    expect(r.severity).toBe("warn");
    expect(r.signal_data.failures).toContain("emq_purchase_below_6");
  });

  it("recommends pixel_reconnect", () => {
    const r = evaluate({ plan: PLAN, pixelHealth: null, now: NOW });
    expect(r.recommendations.map((x) => x.action_type)).toEqual(["pixel_reconnect"]);
  });
});
