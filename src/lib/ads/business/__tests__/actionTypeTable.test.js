import { describe, it, expect } from "vitest";
import {
  ACTION_TYPE_TABLE,
  getActionTypeRow,
  getOutcomeWindowMs,
  isProactiveSafe,
} from "../actionTypeTable";

describe("ACTION_TYPE_TABLE — master §15 verbatim", () => {
  it("contains 21 v5 action types + detected_user_action = 22 rows", () => {
    // Master §15 lists 22 action types but `unpause_campaign` is one CHECK enum
    // value with two sub-cadences (<72h vs >72h pause) — distinguished at
    // runtime via signal_data.pause_duration_h, not via two separate rows.
    expect(ACTION_TYPE_TABLE).toHaveLength(22);
  });

  it("every row has the locked field set", () => {
    for (const row of ACTION_TYPE_TABLE) {
      expect(row).toHaveProperty("actionType");
      expect(row).toHaveProperty("metaLearningImpact");
      expect(row).toHaveProperty("confidence");
      expect(Array.isArray(row.suppressFindingsOn)).toBe(true);
      expect(Array.isArray(row.reEvaluateAtDays)).toBe(true);
    }
  });

  it("confidence values are restricted to the documented set", () => {
    const allowed = new Set(["HIGH", "MEDIUM", "LOW", "UNVERIFIED"]);
    for (const row of ACTION_TYPE_TABLE) expect(allowed.has(row.confidence)).toBe(true);
  });

  it("action types match the lifecycle_actions CHECK enum from Phase A", () => {
    const v5Set = new Set([
      "creative_rotation", "creative_kill", "add_creative_to_existing_adset",
      "audience_edit", "budget_change_under_20pct", "budget_change_over_20pct",
      "offer_change", "lp_change", "link_landing_page_change",
      "pause_campaign", "unpause_campaign", "optimization_event_change",
      "placement_edit", "bid_strategy_change", "schedule_change",
      "geo_edit", "age_or_gender_edit", "product_swap", "pixel_reconnect",
      "regenerate_plan", "remove_winning_ad", "detected_user_action",
    ]);
    const inTable = new Set(ACTION_TYPE_TABLE.map((r) => r.actionType));
    for (const t of v5Set) expect(inTable.has(t)).toBe(true);
  });
});

describe("getActionTypeRow", () => {
  it("returns the row for a known action type", () => {
    const row = getActionTypeRow("audience_edit");
    expect(row).toBeTruthy();
    expect(row.metaLearningImpact).toBe("full reset");
    expect(row.suppressFindingsOn).toEqual(["all"]);
    expect(row.reEvaluateAtDays).toEqual([3, 7, 10]);
  });

  it("returns null for unknown action type", () => {
    expect(getActionTypeRow("not_a_real_action")).toBeNull();
  });
});

describe("getOutcomeWindowMs — replaces v4 hardcoded 72h", () => {
  it("returns the first cadence day in ms (creative_rotation → 3d)", () => {
    expect(getOutcomeWindowMs("creative_rotation")).toBe(3 * 24 * 60 * 60 * 1000);
  });

  it("returns null for terminal actions (pause_campaign)", () => {
    expect(getOutcomeWindowMs("pause_campaign")).toBeNull();
  });

  it("returns 1d for budget_change_under_20pct (fastest cadence)", () => {
    expect(getOutcomeWindowMs("budget_change_under_20pct")).toBe(24 * 60 * 60 * 1000);
  });

  it("returns null for unknown action type", () => {
    expect(getOutcomeWindowMs("ghost_action")).toBeNull();
  });
});

describe("isProactiveSafe — master §15 Meta-safe-zone constraint", () => {
  it("creative actions are proactive-safe (no Meta reset)", () => {
    expect(isProactiveSafe("creative_rotation")).toBe(true);
    expect(isProactiveSafe("creative_kill")).toBe(true);
    expect(isProactiveSafe("add_creative_to_existing_adset")).toBe(true);
  });

  it("full-reset actions are NOT proactive-safe (conflict-card only)", () => {
    expect(isProactiveSafe("audience_edit")).toBe(false);
    expect(isProactiveSafe("budget_change_over_20pct")).toBe(false);
    expect(isProactiveSafe("optimization_event_change")).toBe(false);
    expect(isProactiveSafe("geo_edit")).toBe(false);
    expect(isProactiveSafe("age_or_gender_edit")).toBe(false);
    expect(isProactiveSafe("bid_strategy_change")).toBe(false);
    expect(isProactiveSafe("placement_edit")).toBe(false);
  });

  it("terminal actions are NOT proactive-safe", () => {
    expect(isProactiveSafe("pause_campaign")).toBe(false);
  });

  it("regime-shifting actions are NOT proactive-safe", () => {
    expect(isProactiveSafe("product_swap")).toBe(false);
    expect(isProactiveSafe("regenerate_plan")).toBe(false);
    expect(isProactiveSafe("link_landing_page_change")).toBe(false);
  });

  it("budget_change_under_20pct stays proactive-safe (no Meta reset)", () => {
    expect(isProactiveSafe("budget_change_under_20pct")).toBe(true);
  });

  it("unknown action type is not proactive-safe (default deny)", () => {
    expect(isProactiveSafe("never_seen")).toBe(false);
  });
});
