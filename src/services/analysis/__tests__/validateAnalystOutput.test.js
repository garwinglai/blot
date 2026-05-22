import { describe, it, expect } from "vitest";
import {
  validateAnalystOutput,
  __test__,
} from "../validateAnalystOutput";

const { _resolvesInSnapshot, SURFACE_CONFIDENCE_FLOOR } = __test__;

const SNAPSHOT = {
  campaign: { ctr: 0.015, cpa_cents: 1250 },
  ad_sets: [{ ad_set_id: "as-1", roas: 4.5 }],
  ads: [
    { ad_id: "ad-1", hook_rate: 0.22, frequency: 2.0 },
    { ad_id: "ad-2", hook_rate: 0.10, frequency: 4.5 },
  ],
};

const VALID_OUTPUT = {
  declined: false,
  diagnosis: "Ad #2 hitting fatigue.",
  recommended_action: { type: "kill_ad", target_id: "ad-2", detail: "Frequency 4.5 + drop in hook rate" },
  confidence: 92,
  reasoning: "Frequency exceeded threshold.",
  cited_metrics: ["ads[1].frequency", "ads[1].hook_rate"],
};

describe("_resolvesInSnapshot", () => {
  it("returns true for known paths", () => {
    expect(_resolvesInSnapshot(SNAPSHOT, "campaign.ctr")).toBe(true);
    expect(_resolvesInSnapshot(SNAPSHOT, "ads[0].hook_rate")).toBe(true);
  });

  it("returns false for unknown paths", () => {
    expect(_resolvesInSnapshot(SNAPSHOT, "campaign.not_a_field")).toBe(false);
    expect(_resolvesInSnapshot(SNAPSHOT, "ads[99].x")).toBe(false);
  });

  it("supports wildcard array paths", () => {
    expect(_resolvesInSnapshot(SNAPSHOT, "ads[].hook_rate")).toBe(true);
    expect(_resolvesInSnapshot(SNAPSHOT, "ads[].nonexistent")).toBe(false);
  });
});

describe("validateAnalystOutput", () => {
  it("accepts a clean output and surfaces it at confidence ≥ 90", () => {
    const r = validateAnalystOutput(VALID_OUTPUT, { snapshot: SNAPSHOT, passResults: [] });
    expect(r.valid).toBe(true);
    expect(r.surfaced).toBe(true);
    expect(r.confidence).toBe(92);
  });

  it("does NOT surface at confidence < 90 even when valid", () => {
    const out = { ...VALID_OUTPUT, confidence: 75 };
    const r = validateAnalystOutput(out, { snapshot: SNAPSHOT, passResults: [] });
    expect(r.valid).toBe(true);
    expect(r.surfaced).toBe(false);
  });

  it("clamps confidence to 0-100", () => {
    const out = { ...VALID_OUTPUT, confidence: 150 };
    const r = validateAnalystOutput(out, { snapshot: SNAPSHOT, passResults: [] });
    expect(r.confidence).toBe(100);
  });

  it("drops invalid cited_metrics + reports them", () => {
    const out = {
      ...VALID_OUTPUT,
      cited_metrics: ["ads[1].frequency", "campaign.not_a_field", "ghost.path"],
    };
    const r = validateAnalystOutput(out, { snapshot: SNAPSHOT, passResults: [] });
    expect(r.valid).toBe(false);
    expect(r.reasons[0]).toMatch(/Cited unknown/);
    expect(r.output.cited_metrics).toEqual(["ads[1].frequency"]);
  });

  it("rejects kill_ad when target_id isn't in snapshot.ads", () => {
    const out = {
      ...VALID_OUTPUT,
      recommended_action: { ...VALID_OUTPUT.recommended_action, target_id: "ghost-ad" },
    };
    const r = validateAnalystOutput(out, { snapshot: SNAPSHOT, passResults: [] });
    expect(r.valid).toBe(false);
    expect(r.reasons.some((x) => x.match(/kill_ad/))).toBe(true);
  });

  it("rejects scale_ad_set when target_id isn't in snapshot.ad_sets", () => {
    const out = {
      ...VALID_OUTPUT,
      recommended_action: { type: "scale_ad_set", target_id: "ghost-as", detail: "x" },
    };
    const r = validateAnalystOutput(out, { snapshot: SNAPSHOT, passResults: [] });
    expect(r.valid).toBe(false);
  });

  it("rewrites action to review_setup when pass0a halt is active + LLM tried to act", () => {
    const passResults = [
      {
        pass_name: "pass0a_critical_signals",
        halt_downstream: true,
        findings: [{ severity: "critical", detail: "billing" }],
      },
    ];
    const r = validateAnalystOutput(VALID_OUTPUT, { snapshot: SNAPSHOT, passResults });
    expect(r.output.recommended_action.type).toBe("review_setup");
    expect(r.valid).toBe(false);
  });

  it("returns safe fallback when output is declined", () => {
    const r = validateAnalystOutput(
      { declined: true, decline_reason: "LLM unavailable" },
      { snapshot: SNAPSHOT, passResults: [] },
    );
    expect(r.valid).toBe(false);
    expect(r.surfaced).toBe(false);
    expect(r.output.recommended_action.type).toBe("review_setup");
  });

  it("uses SURFACE_CONFIDENCE_FLOOR=90", () => {
    expect(SURFACE_CONFIDENCE_FLOOR).toBe(90);
  });
});
