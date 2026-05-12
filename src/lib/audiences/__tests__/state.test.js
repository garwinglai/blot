import { describe, it, expect } from "vitest";
import {
  classifyAudienceState,
  classifyAudienceStateLoose,
  canSeedAudience,
  canUseRetention,
  MIN_MATCH_USABLE,
  META_MIN_AUDIENCE_FOR_RETENTION,
} from "../state";

const baseRow = {
  status: "uploaded",
  past_customers_audience_id: "ca_123",
};

describe("classifyAudienceState — Meta authoritative signals", () => {
  it("operation_status=441 → matching, even if delivery_status is set", () => {
    expect(classifyAudienceState({
      ...baseRow,
      meta_operation_status: 441,
      meta_delivery_status: 200,
    })).toBe("matching");
  });

  it("operation_status=200 + delivery_status=200 → ready", () => {
    expect(classifyAudienceState({
      ...baseRow,
      meta_operation_status: 200,
      meta_delivery_status: 200,
    })).toBe("ready");
  });

  it("operation_status=200 + delivery_status=300 → too_small (regardless of match_count)", () => {
    expect(classifyAudienceState({
      ...baseRow,
      meta_operation_status: 200,
      meta_delivery_status: 300,
      meta_match_count: 999, // doesn't matter — Meta says it's too small
    })).toBe("too_small");
  });

  it("operation_status=200 + delivery_status=400 → failed", () => {
    expect(classifyAudienceState({
      ...baseRow,
      meta_operation_status: 200,
      meta_delivery_status: 414,
    })).toBe("failed");
  });

  it("delivery_status=200 but no past_customers_audience_id → unknown (defensive)", () => {
    expect(classifyAudienceState({
      status: "uploaded",
      past_customers_audience_id: null,
      meta_operation_status: 200,
      meta_delivery_status: 200,
    })).toBe("unknown");
  });
});

describe("classifyAudienceState — legacy match_count fallback", () => {
  it("op_status null + match_count null → matching", () => {
    expect(classifyAudienceState({ ...baseRow, meta_match_count: null })).toBe("matching");
  });

  it("op_status null + match_count < 100 → too_small", () => {
    expect(classifyAudienceState({ ...baseRow, meta_match_count: 50 })).toBe("too_small");
  });

  it("op_status null + match_count >= 100 → ready", () => {
    expect(classifyAudienceState({ ...baseRow, meta_match_count: 250 })).toBe("ready");
  });
});

describe("classifyAudienceState — pre-upload states", () => {
  it("pending_meta → tos_pending", () => {
    expect(classifyAudienceState({ status: "pending_meta" })).toBe("tos_pending");
  });
  it("uploading → matching", () => {
    expect(classifyAudienceState({ status: "uploading" })).toBe("matching");
  });
  it("failed → failed", () => {
    expect(classifyAudienceState({ status: "failed" })).toBe("failed");
  });
  it("null list → unknown", () => {
    expect(classifyAudienceState(null)).toBe("unknown");
  });
});

describe("classifyAudienceStateLoose — both signatures", () => {
  it("legacy (status, matchCount) still works", () => {
    expect(classifyAudienceStateLoose("uploaded", 250)).toBe("ready");
    expect(classifyAudienceStateLoose("uploaded", 50)).toBe("too_small");
    expect(classifyAudienceStateLoose("uploaded", null)).toBe("matching");
  });

  it("new options-bag signature reads delivery_status", () => {
    expect(classifyAudienceStateLoose({
      status: "uploaded",
      deliveryStatus: 200,
      operationStatus: 200,
    })).toBe("ready");

    expect(classifyAudienceStateLoose({
      status: "uploaded",
      deliveryStatus: 300,
      operationStatus: 200,
      matchCount: 999,
    })).toBe("too_small");
  });
});

describe("canSeedAudience", () => {
  it("returns true when delivery_status=200 (deliverable)", () => {
    expect(canSeedAudience({
      ...baseRow,
      meta_operation_status: 200,
      meta_delivery_status: 200,
    })).toBe(true);
  });

  it("returns false when delivery_status=300 (too small)", () => {
    expect(canSeedAudience({
      ...baseRow,
      meta_operation_status: 200,
      meta_delivery_status: 300,
    })).toBe(false);
  });

  it("returns true on legacy row with match_count >= 100", () => {
    expect(canSeedAudience({ ...baseRow, meta_match_count: 150 })).toBe(true);
  });

  it("returns false on legacy row with match_count < 100", () => {
    expect(canSeedAudience({ ...baseRow, meta_match_count: 50 })).toBe(false);
  });
});

describe("canUseRetention", () => {
  it("returns true: delivery_status=200, match_count >= 1000, !is_floor", () => {
    expect(canUseRetention({
      ...baseRow,
      meta_operation_status: 200,
      meta_delivery_status: 200,
      meta_match_count: 1500,
      meta_match_count_is_floor: false,
    })).toBe(true);
  });

  it("returns false when count is privacy-floored, even at delivery_status=200", () => {
    expect(canUseRetention({
      ...baseRow,
      meta_operation_status: 200,
      meta_delivery_status: 200,
      meta_match_count: null,
      meta_match_count_is_floor: true,
    })).toBe(false);
  });

  it("returns false when delivery_status=200 but match_count < 1000", () => {
    expect(canUseRetention({
      ...baseRow,
      meta_operation_status: 200,
      meta_delivery_status: 200,
      meta_match_count: 800,
      meta_match_count_is_floor: false,
    })).toBe(false);
  });

  it("returns false when audience is not ready (delivery_status=300)", () => {
    expect(canUseRetention({
      ...baseRow,
      meta_operation_status: 200,
      meta_delivery_status: 300,
      meta_match_count: 1500,
    })).toBe(false);
  });

  it("legacy row: returns true when match_count >= 1000 and op_status is null", () => {
    expect(canUseRetention({
      ...baseRow,
      meta_match_count: 1500,
    })).toBe(true);
  });

  it("legacy row: returns false when match_count < 1000", () => {
    expect(canUseRetention({
      ...baseRow,
      meta_match_count: 500,
    })).toBe(false);
  });
});

describe("exported constants", () => {
  it("MIN_MATCH_USABLE = 100", () => {
    expect(MIN_MATCH_USABLE).toBe(100);
  });
  it("META_MIN_AUDIENCE_FOR_RETENTION = 1000", () => {
    expect(META_MIN_AUDIENCE_FOR_RETENTION).toBe(1000);
  });
});
