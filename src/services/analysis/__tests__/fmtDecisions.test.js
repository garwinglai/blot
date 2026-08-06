import { describe, it, expect } from "vitest";
import { fmtDecisions } from "../buildCampaignContext";

/**
 * The chat-side read-back of the decision ledger. It used to render off
 * `action_taken` / `recommendation`, columns the execute route never writes — so
 * every move Blot had made read back as "— → pending". These lock it to the columns
 * that are actually written.
 */
describe("fmtDecisions", () => {
  it("describes an added creative with the angle and hook it tested", () => {
    const s = fmtDecisions([
      {
        action_type: "add_creative",
        entity_type: "adset",
        entity_id: "as_1",
        params: { entity_name: "Cold US 25-45", angle: "problem-led", hook: "Still scrubbing pans?", headline: "Ten seconds" },
        outcome: "improved",
        post_metrics: { cpa_change_pct: -18.4 },
        executed_at: "2026-08-01T12:00:00Z",
      },
    ]);
    expect(s).toContain("added a new creative to Cold US 25-45");
    expect(s).toContain("angle: problem-led");
    expect(s).toContain('hook: "Still scrubbing pans?"');
    expect(s).toContain("improved (cost per result -18%)");
    // The old read-back rendered every executed move as "— → pending".
    expect(s.split("\n").find((l) => l.startsWith("- "))).not.toContain("pending");
  });

  it("reads a budget move in dollars, both directions", () => {
    const s = fmtDecisions([
      { action_type: "scale", entity_type: "campaign", params: { entity_name: "Q3 push", current_budget_cents: 5000, new_budget_cents: 6000 }, executed_at: "2026-08-01T12:00:00Z" },
      { action_type: "reduce", entity_type: "adset", params: { entity_name: "Broad", current_budget_cents: 4000, new_budget_cents: 3000 }, executed_at: "2026-08-01T12:00:00Z" },
    ]);
    expect(s).toContain("raised Q3 push's budget $50.00 → $60.00/day");
    expect(s).toContain("cut Broad's budget $40.00 → $30.00/day");
  });

  it("calls a CUT a cut even when it was logged under the scale verb", () => {
    // Real shape from the live ledger: scale_budget runs both ways, so `scale` rows
    // carry decreases (increase_pct -20). Reading direction off the verb would record
    // a raise that never happened.
    const s = fmtDecisions([
      { action_type: "scale", entity_type: "campaign", params: { entity_name: "TOF", current_budget_cents: 7776, new_budget_cents: 6221, increase_pct: -20 }, executed_at: "2026-06-26T07:44:04Z" },
    ]);
    expect(s).toContain("cut TOF's budget $77.76 → $62.21/day");
    expect(s).not.toContain("raised");
  });

  it("marks a move that never landed as failed, not pending", () => {
    const s = fmtDecisions([
      { action_type: "pause", entity_type: "ad", entity_id: "ad_9", params: {}, error: "Meta rejected it", created_at: "2026-08-01T12:00:00Z" },
    ]);
    expect(s).toContain("paused ad ad_9");
    expect(s).toContain("FAILED (never landed on Meta)");
  });

  it("says a fresh move is too early to judge rather than implying it did nothing", () => {
    const s = fmtDecisions([
      { action_type: "archive", entity_type: "ad", params: { entity_name: "Old hero" }, executed_at: "2026-08-04T12:00:00Z" },
    ]);
    expect(s).toContain("archived ad Old hero → too early to judge");
  });

  it("falls back to the legacy column for rows written before the route existed", () => {
    const s = fmtDecisions([
      { action_type: "some_legacy_verb", action_taken: "cut spend on the losing ad set", outcome: "improved", created_at: "2026-07-01T12:00:00Z" },
    ]);
    expect(s).toContain("cut spend on the losing ad set → improved");
  });
});
