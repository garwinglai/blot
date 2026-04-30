import { describe, it, expect } from "vitest";
import { computeStageSeverity } from "./severity";

describe("computeStageSeverity — unmeasured states", () => {
  it("requires_met false → unmeasured (regardless of observed)", () => {
    const r = computeStageSeverity({ observed_pct: 5, low_pct: 6, high_pct: 12, requires_met: false });
    expect(r).toBe("unmeasured");
  });

  it("observed_pct null → unmeasured (Phase C default)", () => {
    expect(computeStageSeverity({ observed_pct: null, low_pct: 6, high_pct: 12 })).toBe("unmeasured");
  });

  it("observed_pct undefined → unmeasured", () => {
    expect(computeStageSeverity({ low_pct: 6, high_pct: 12 })).toBe("unmeasured");
  });

  it("low_pct or high_pct missing → unmeasured", () => {
    expect(computeStageSeverity({ observed_pct: 8, high_pct: 12 })).toBe("unmeasured");
    expect(computeStageSeverity({ observed_pct: 8, low_pct: 6 })).toBe("unmeasured");
  });
});

describe("computeStageSeverity — within and below band", () => {
  it("observed inside band → ok", () => {
    expect(computeStageSeverity({ observed_pct: 8, low_pct: 6, high_pct: 12, requires_met: true })).toBe("ok");
  });

  it("observed exactly at low_pct → ok (boundary)", () => {
    expect(computeStageSeverity({ observed_pct: 6, low_pct: 6, high_pct: 12, requires_met: true })).toBe("ok");
  });

  it("observed at 0.95× low_pct → watch (0.9–1.0× band)", () => {
    expect(computeStageSeverity({ observed_pct: 5.7, low_pct: 6, high_pct: 12, requires_met: true })).toBe("watch");
  });

  it("observed exactly at 0.9× low_pct → watch (boundary)", () => {
    expect(computeStageSeverity({ observed_pct: 5.4, low_pct: 6, high_pct: 12, requires_met: true })).toBe("watch");
  });

  it("observed at 0.80× low_pct → warn (0.7–0.9× band)", () => {
    expect(computeStageSeverity({ observed_pct: 4.8, low_pct: 6, high_pct: 12, requires_met: true })).toBe("warn");
  });

  it("observed exactly at 0.7× low_pct → warn (boundary)", () => {
    expect(computeStageSeverity({ observed_pct: 4.2, low_pct: 6, high_pct: 12, requires_met: true })).toBe("warn");
  });

  it("observed below 0.7× low_pct → critical", () => {
    expect(computeStageSeverity({ observed_pct: 3, low_pct: 6, high_pct: 12, requires_met: true })).toBe("critical");
  });

  it("observed at 0.5× low_pct → critical", () => {
    expect(computeStageSeverity({ observed_pct: 3, low_pct: 6, high_pct: 12, requires_met: true })).toBe("critical");
  });
});

describe("computeStageSeverity — above band", () => {
  it("observed exactly at high_pct → info_above (boundary)", () => {
    expect(computeStageSeverity({ observed_pct: 12, low_pct: 6, high_pct: 12, requires_met: true })).toBe("info_above");
  });

  it("observed at high_pct × 1.15 → info_above", () => {
    expect(computeStageSeverity({ observed_pct: 13.8, low_pct: 6, high_pct: 12, requires_met: true })).toBe("info_above");
  });

  it("observed exactly at high_pct × 1.3 → info_above (boundary)", () => {
    expect(computeStageSeverity({ observed_pct: 15.6, low_pct: 6, high_pct: 12, requires_met: true })).toBe("info_above");
  });

  it("observed above high_pct × 1.3 → ok (cap not punished — out of info_above scope)", () => {
    // Anything beyond 1.3× high falls through to the next branch (>= low) → ok.
    // This is the master Section 20 rule: info_above is bounded; runaway-high
    // signals don't get a special tier in v1.
    expect(computeStageSeverity({ observed_pct: 20, low_pct: 6, high_pct: 12, requires_met: true })).toBe("ok");
  });
});

describe("computeStageSeverity — requires_met defaults", () => {
  it("requires_met undefined → treated as met (proceeds with observed)", () => {
    expect(computeStageSeverity({ observed_pct: 8, low_pct: 6, high_pct: 12 })).toBe("ok");
  });

  it("requires_met true + null observed → unmeasured", () => {
    expect(computeStageSeverity({ observed_pct: null, low_pct: 6, high_pct: 12, requires_met: true })).toBe("unmeasured");
  });
});
