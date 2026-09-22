import { describe, it, expect } from "vitest";
import { extractActionValue, CLICK_ONLY_WINDOW, CONFIRMED_ATTRIBUTION_WINDOWS } from "../insights";

/**
 * Meta returns one object per action type, and when a request names
 * `action_attribution_windows` it adds a KEY PER WINDOW to each of those objects. So a single `lead`
 * entry can carry both the count on the ad set's own setting and the same conversions counted on
 * clicks only — the gap between them being view-through, people who saw the ad and never clicked.
 *
 * ⚠️ Nothing requests those windows today. The parameter is opt-in precisely because it could not be
 * verified against Meta's reference, and passing it REDEFINES `value` for that call — see the note in
 * insights.js. This pins the reader so the basis is unambiguous whenever a caller does opt in.
 */
const actions = [
  { action_type: "lead", value: "23", "7d_click": "18", "1d_view": "5" },
  { action_type: "landing_page_view", value: "9087" }, // no windows requested for this one
];

describe("extractActionValue", () => {
  it("reads the default value when no window is named", () => {
    expect(extractActionValue(actions, "lead")).toBe(23);
    expect(extractActionValue(actions, "landing_page_view")).toBe(9087);
  });

  it("reads one attribution basis off the same action", () => {
    expect(extractActionValue(actions, "lead", CLICK_ONLY_WINDOW)).toBe(18);
    expect(extractActionValue(actions, "lead", "1d_view")).toBe(5);
  });

  /**
   * ⚠️ NULL, NOT ZERO. "Meta did not report this basis" and "this basis counted zero" are different
   * facts, and a 0 here would turn a missing field into a 100% view-through share — inventing the
   * exact finding this is meant to measure.
   */
  it("returns null for a window Meta did not report, and 0 only without a window", () => {
    expect(extractActionValue(actions, "landing_page_view", CLICK_ONLY_WINDOW)).toBeNull();
    expect(extractActionValue(actions, "purchase", CLICK_ONLY_WINDOW)).toBeNull();
    expect(extractActionValue([], "lead", CLICK_ONLY_WINDOW)).toBeNull();
    expect(extractActionValue(null, "lead", CLICK_ONLY_WINDOW)).toBeNull();
    // Unwindowed callers keep the old contract exactly: a missing action is 0.
    expect(extractActionValue(actions, "purchase")).toBe(0);
    expect(extractActionValue(null, "lead")).toBe(0);
  });

  it("treats an unparseable window value as unreported", () => {
    expect(extractActionValue([{ action_type: "lead", value: "23", "7d_click": "" }], "lead", CLICK_ONLY_WINDOW)).toBeNull();
  });

  /** ⚠️ 7d_view and 28d_view were REMOVED from the Ads Insights API in January 2026. */
  it("lists only windows confirmed against Meta's reference", () => {
    expect(CONFIRMED_ATTRIBUTION_WINDOWS).toEqual(["1d_click", "7d_click", "28d_click", "1d_view"]);
    expect(CONFIRMED_ATTRIBUTION_WINDOWS).not.toContain("7d_view");
    expect(CONFIRMED_ATTRIBUTION_WINDOWS).not.toContain("28d_view");
    // ⚠️ And NOT "default" — it could not be verified as a valid enum, and the documented way to
    // report on the ad set's own setting is the separate use_unified_attribution_setting boolean.
    expect(CONFIRMED_ATTRIBUTION_WINDOWS).not.toContain("default");
  });
});
