/**
 * Analyzer pipeline integration test.
 *
 * Wires the real modules together end-to-end (snapshot → 9 passes → LLM →
 * Layer-3 guardrails) with the LLM call mocked at the router boundary.
 * Catches breakage at module seams that unit tests miss.
 *
 * What this test covers that unit tests don't:
 *   - Pass results actually flow into the analyst prompt builder
 *   - The validator correctly cross-checks LLM output against the real
 *     pass results (e.g. pass 0a halt → action rewrite)
 *   - cited_metrics paths actually resolve in real snapshots
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const mockState = {
  llmResponse: null,
  llmThrow: null,
};

vi.mock("@/lib/ai/core/router", () => ({
  generateObjectWithFallback: vi.fn(async () => {
    if (mockState.llmThrow) throw mockState.llmThrow;
    return { object: mockState.llmResponse };
  }),
}));

import { runAnalysisPasses } from "../runAnalysisPasses";
import { runAnalystLlm } from "../runAnalystLlm";
import { validateAnalystOutput } from "../validateAnalystOutput";

const HEALTHY_SNAPSHOT = {
  plan_id: "plan-1",
  user_id: "user-1",
  campaign: {
    id: "c1",
    meta_campaign_id: "meta_c1",
    status: "active",
    name: "Test campaign",
    days_running: 14,
    impressions: 50000,
    clicks: 750,
    conversions: 40,
    spend_cents: 50000,
    revenue_cents: 200000,
    ctr: 0.015,
    cpa_cents: 1250,
    roas: 4.0,
  },
  data_window: { start_iso: "2026-05-15", end_iso: "2026-05-22", days: 7 },
  funnel: {
    impressions: 50000,
    link_clicks: 750,
    landing_page_views: 700,
    add_to_carts: 60,
    initiate_checkouts: 50,
    purchases: 40,
  },
  ad_sets: [
    { ad_set_id: "as1", impressions: 25000, clicks: 380, conversions: 25, spend_cents: 25000, roas: 5.0 },
    { ad_set_id: "as2", impressions: 25000, clicks: 370, conversions: 15, spend_cents: 25000, roas: 3.0 },
  ],
  ads: [
    { ad_id: "ad-1", ad_set_id: "as1", days_in_window: 7, impressions: 25000, clicks: 380, conversions: 25, spend_cents: 25000, ctr: 0.015, hook_rate: 0.25, frequency: 2.0, cpa_cents: 1000, roas: 5.0, effective_status: "ACTIVE" },
    { ad_id: "ad-2", ad_set_id: "as2", days_in_window: 7, impressions: 25000, clicks: 370, conversions: 15, spend_cents: 25000, ctr: 0.015, hook_rate: 0.22, frequency: 1.8, cpa_cents: 1667, roas: 3.0, effective_status: "ACTIVE" },
  ],
  pixel_health: {
    emq_scores: { Purchase: 7.5, AddToCart: 7.0 },
    capi_coverage: { Purchase: 0.8 },
  },
  recent_outcomes: [],
};

async function runFullPipeline({ snapshot, plan = null, thresholds = null }) {
  const passOutput = await runAnalysisPasses({ snapshot, plan, thresholds });
  const llmOutput = await runAnalystLlm({
    snapshot,
    passResults: passOutput.results,
    thresholds,
  });
  const validation = validateAnalystOutput(llmOutput, {
    snapshot,
    passResults: passOutput.results,
  });
  return { passOutput, llmOutput, validation };
}

beforeEach(() => {
  mockState.llmResponse = null;
  mockState.llmThrow = null;
});

describe("analyzer pipeline — happy path", () => {
  it("flows pass results → LLM → validator → surfaced decision", async () => {
    mockState.llmResponse = {
      diagnosis: "Campaign is performing well across audiences.",
      recommended_action: { type: "wait", target_id: null, detail: "Hold." },
      confidence: 80,
      reasoning: "ROAS at 4x is healthy; no per-ad concerns.",
      cited_metrics: ["campaign.roas", "campaign.cpa_cents"],
    };
    const { passOutput, validation } = await runFullPipeline({ snapshot: HEALTHY_SNAPSHOT });

    expect(passOutput.results.length).toBeGreaterThan(0);
    expect(passOutput.halted).toBe(false);
    expect(validation.valid).toBe(true);
    // confidence 80 < SURFACE_CONFIDENCE_FLOOR (90) → don't surface
    expect(validation.surfaced).toBe(false);
    expect(validation.output.recommended_action.type).toBe("wait");
  });

  it("surfaces when confidence ≥ 90 and validation clean", async () => {
    mockState.llmResponse = {
      diagnosis: "Healthy state.",
      recommended_action: { type: "wait", target_id: null, detail: "Hold." },
      confidence: 95,
      reasoning: "All passes clean.",
      cited_metrics: ["campaign.roas"],
    };
    const { validation } = await runFullPipeline({ snapshot: HEALTHY_SNAPSHOT });
    expect(validation.surfaced).toBe(true);
    expect(validation.confidence).toBe(95);
  });
});

describe("analyzer pipeline — guardrails fire", () => {
  it("invalidates output that cites a non-existent metric path", async () => {
    mockState.llmResponse = {
      diagnosis: "Looks fine.",
      recommended_action: { type: "wait", target_id: null, detail: "Hold." },
      confidence: 92,
      reasoning: "OK.",
      cited_metrics: ["campaign.does_not_exist", "campaign.roas"],
    };
    const { validation } = await runFullPipeline({ snapshot: HEALTHY_SNAPSHOT });
    expect(validation.valid).toBe(false);
    expect(validation.reasons.join(" ")).toMatch(/does_not_exist/);
    // valid citation kept
    expect(validation.output.cited_metrics).toEqual(["campaign.roas"]);
    expect(validation.surfaced).toBe(false);
  });

  it("invalidates kill_ad targeting a non-existent ad_id", async () => {
    mockState.llmResponse = {
      diagnosis: "Ad fatigue.",
      recommended_action: { type: "kill_ad", target_id: "ghost-ad", detail: "Kill it." },
      confidence: 95,
      reasoning: "High frequency.",
      cited_metrics: [],
    };
    const { validation } = await runFullPipeline({ snapshot: HEALTHY_SNAPSHOT });
    expect(validation.valid).toBe(false);
    expect(validation.reasons.join(" ")).toMatch(/ghost-ad/);
  });

  it("rewrites action to review_setup when pass 0a halt is active", async () => {
    // Snapshot with zero impressions → pass 0a halts
    const haltedSnap = {
      ...HEALTHY_SNAPSHOT,
      campaign: { ...HEALTHY_SNAPSHOT.campaign, impressions: 0, days_running: 3 },
    };
    mockState.llmResponse = {
      diagnosis: "Critical issue but model still suggests kill.",
      recommended_action: { type: "kill_ad", target_id: "ad-1", detail: "Kill." },
      confidence: 95,
      reasoning: "Wrong call.",
      cited_metrics: [],
    };
    const { passOutput, validation } = await runFullPipeline({ snapshot: haltedSnap });
    expect(passOutput.halted).toBe(true);
    expect(passOutput.halt_pass).toMatch(/pass0a/);
    // Guardrail rewrote the action
    expect(validation.output.recommended_action.type).toBe("review_setup");
    expect(validation.valid).toBe(false);
  });
});

describe("analyzer pipeline — degraded data", () => {
  it("survives missing pixel_health (pass 2 flags, downstream still runs)", async () => {
    const noPixelSnap = { ...HEALTHY_SNAPSHOT, pixel_health: null };
    mockState.llmResponse = {
      diagnosis: "Limited signal.",
      recommended_action: { type: "wait", target_id: null, detail: "Tighten CAPI." },
      confidence: 70,
      reasoning: "Pixel quality unknown.",
      cited_metrics: ["pixel_health"],
    };
    const { passOutput, validation } = await runFullPipeline({ snapshot: noPixelSnap });
    expect(passOutput.halted).toBe(false);
    expect(passOutput.results.length).toBeGreaterThan(5); // all passes ran
    const pass2 = passOutput.results.find((r) => r.pass_name === "pass2_signal_quality");
    expect(pass2.status).toBe("flagged");
    expect(validation.valid).toBe(true);
  });

  it("survives empty ads array", async () => {
    const noAdsSnap = { ...HEALTHY_SNAPSHOT, ads: [] };
    mockState.llmResponse = {
      diagnosis: "No ad-level signal.",
      recommended_action: { type: "wait", target_id: null, detail: "Wait." },
      confidence: 50,
      reasoning: "No ads yet.",
      cited_metrics: [],
    };
    const { passOutput, validation } = await runFullPipeline({ snapshot: noAdsSnap });
    expect(passOutput.halted).toBe(false);
    expect(validation.valid).toBe(true);
  });

  it("returns declined when LLM throws", async () => {
    mockState.llmThrow = new Error("anthropic 503");
    const { llmOutput, validation } = await runFullPipeline({ snapshot: HEALTHY_SNAPSHOT });
    expect(llmOutput.declined).toBe(true);
    expect(llmOutput.decline_reason).toMatch(/anthropic 503/);
    expect(validation.valid).toBe(false);
    expect(validation.surfaced).toBe(false);
    expect(validation.output.recommended_action.type).toBe("review_setup");
  });

  it("returns declined when snapshot is skipped", async () => {
    const skipped = { skipped: true, skip_reason: "campaign too young" };
    const { passOutput, validation } = await runFullPipeline({ snapshot: skipped });
    expect(passOutput.halted).toBe(true);
    expect(validation.surfaced).toBe(false);
  });
});

describe("analyzer pipeline — pass cross-talk", () => {
  it("pass 5 receives pass 4 leak target", async () => {
    // Snapshot with a clear LP-view leak
    const leakySnap = {
      ...HEALTHY_SNAPSHOT,
      funnel: { ...HEALTHY_SNAPSHOT.funnel, landing_page_views: 100 }, // 100/750 = 13%, way below 85% typical
    };
    mockState.llmResponse = {
      diagnosis: "LP gap.",
      recommended_action: { type: "wait", target_id: null, detail: "Investigate LP." },
      confidence: 60,
      reasoning: "Drop at LP step.",
      cited_metrics: [],
    };
    const { passOutput } = await runFullPipeline({ snapshot: leakySnap });
    const pass4 = passOutput.results.find((r) => r.pass_name === "pass4_funnel_waterfall");
    const pass5 = passOutput.results.find((r) => r.pass_name === "pass5_leak_diagnosis");
    expect(pass4._worst_leak).toBe("lp_view_rate");
    expect(pass5.status).toBe("flagged");
    expect(pass5.findings[0].detail).toMatch(/landing page/i);
  });

  it("pass 8 emits kill_ad hint when pass 6 finds a fatigue candidate", async () => {
    const fatigueSnap = {
      ...HEALTHY_SNAPSHOT,
      ads: [
        { ...HEALTHY_SNAPSHOT.ads[0], frequency: 5.5 }, // way above default fatigue mid (4.0)
        HEALTHY_SNAPSHOT.ads[1],
      ],
    };
    mockState.llmResponse = {
      diagnosis: "Fatigued.",
      recommended_action: { type: "kill_ad", target_id: "ad-1", detail: "High freq." },
      confidence: 92,
      reasoning: "Frequency 5.5",
      cited_metrics: ["ads[].frequency"],
    };
    // NOTE on shape: passes (pass6, pass0b, etc.) expect the flat threshold
    // map `{ fatigue_frequency: { mid, ... }, ... }`, while runAnalystLlm
    // expects the cascade envelope `{ declined, thresholds: { ... } }`.
    // A real production caller has to normalize between these. For this
    // test we pass the flat shape (passes drive the assertion); the LLM
    // mock returns a synthetic response either way.
    const thresholds = {
      fatigue_frequency: { low: 3.5, mid: 4.0, high: 4.5 },
    };
    const { passOutput, validation } = await runFullPipeline({ snapshot: fatigueSnap, thresholds });
    const pass8 = passOutput.results.find((r) => r.pass_name === "pass8_action_recommendation");
    expect(pass8.findings.some((f) => f.evidence?.hint_type === "kill_ad")).toBe(true);
    expect(validation.valid).toBe(true);
    expect(validation.surfaced).toBe(true);
  });
});

/**
 * ── Threshold-shape contract ─────────────────────────────────────────────
 *
 * generateThresholds() returns the cascade ENVELOPE:
 *   { declined, thresholds: { fatigue_frequency: {...}, ... },
 *     source, caveats, bucket_key, ... }
 *
 * The TWO consumers want DIFFERENT shapes:
 *   - runAnalysisPasses → FLAT map (envelope.thresholds)
 *   - runAnalystLlm     → FULL envelope (to read .declined for the prompt)
 *
 * The caller (cron / API) is responsible for unwrapping for passes while
 * passing the full envelope to the analyst. These tests lock that in so
 * a future "let's unify the shape" refactor can't silently break either
 * consumer.
 */
describe("threshold-shape contract", () => {
  // A complete envelope as generateThresholds() would return it.
  const ENVELOPE = {
    declined: false,
    thresholds: {
      fatigue_frequency: { low: 3.5, mid: 4.0, high: 4.5 },
    },
    overall_reasoning: "synthetic",
    caveats: [],
    bucket_key: "test/bucket/v1",
    source: "llm",
    threshold_set_id: "tset-1",
  };

  // The "high-fatigue" snapshot pass 6 needs to fire on
  const FATIGUE_SNAP = {
    ...HEALTHY_SNAPSHOT,
    ads: [
      { ...HEALTHY_SNAPSHOT.ads[0], frequency: 5.5 },
      HEALTHY_SNAPSHOT.ads[1],
    ],
  };

  it("passes correctly unwrap envelope.thresholds → fatigue fires", async () => {
    mockState.llmResponse = {
      diagnosis: "fatigue",
      recommended_action: { type: "kill_ad", target_id: "ad-1", detail: "kill" },
      confidence: 92,
      reasoning: "x",
      cited_metrics: [],
    };
    // Caller does the unwrap correctly:
    const flatForPasses = ENVELOPE.declined ? null : ENVELOPE.thresholds;
    const passOutput = await runAnalysisPasses({
      snapshot: FATIGUE_SNAP,
      thresholds: flatForPasses,
    });
    const pass6 = passOutput.results.find((r) => r.pass_name === "pass6_per_ad_differentiation");
    const fatigueFinding = pass6.findings.find(
      (f) => f.evidence?.trigger === "fatigue_frequency",
    );
    expect(fatigueFinding).toBeDefined();
    expect(fatigueFinding.target_id).toBe("ad-1");
  });

  it("analyst receives full envelope and renders thresholds in the prompt", async () => {
    mockState.llmResponse = {
      diagnosis: "ok",
      recommended_action: { type: "wait", target_id: null, detail: "wait" },
      confidence: 80,
      reasoning: "x",
      cited_metrics: [],
    };
    const { generateObjectWithFallback } = await import("@/lib/ai/core/router");
    const llmOutput = await runAnalystLlm({
      snapshot: FATIGUE_SNAP,
      passResults: [],
      thresholds: ENVELOPE, // FULL envelope
    });
    expect(llmOutput.declined).toBe(false);
    // The prompt should include the flattened threshold ranges. Reach into
    // the mock call to verify.
    const lastCall = generateObjectWithFallback.mock.calls.at(-1)[1];
    expect(lastCall.prompt).toMatch(/ACTIVE THRESHOLDS/);
    expect(lastCall.prompt).toMatch(/fatigue_frequency/);
    expect(lastCall.prompt).toMatch(/"mid":\s*4/);
  });

  // ── Negative tests: lock in the failure mode of WRONG shape ─────────────

  it("passes receive envelope by mistake → silently fire NO kill (regression guard)", async () => {
    // Bug scenario: caller forgot to unwrap and passed the full envelope.
    // pass6 reads envelope.fatigue_frequency = undefined → no kill candidate.
    // This is the silent failure we're guarding against. If anyone "fixes"
    // pass6 to read envelope.thresholds.fatigue_frequency, this test should
    // be revisited — the contract changed and runAnalysisPasses' JSDoc
    // needs updating too.
    const passOutput = await runAnalysisPasses({
      snapshot: FATIGUE_SNAP,
      thresholds: ENVELOPE, // WRONG: should be ENVELOPE.thresholds
    });
    const pass6 = passOutput.results.find((r) => r.pass_name === "pass6_per_ad_differentiation");
    const fatigueFinding = pass6.findings.find(
      (f) => f.evidence?.trigger === "fatigue_frequency",
    );
    expect(fatigueFinding).toBeUndefined();
  });

  it("analyst receives flat map by mistake → threshold values do NOT reach the prompt", async () => {
    // Bug scenario: caller pre-unwrapped before handing to the analyst.
    // analyst walks flatMap.thresholds → undefined → Object.entries({}) → []
    // so the prompt renders ACTIVE THRESHOLDS as {} or { declined: true }.
    // Either way, the threshold VALUES (fatigue_frequency, etc.) don't
    // reach the LLM. That's the silent-failure mode the JSDoc warns about.
    mockState.llmResponse = {
      diagnosis: "ok",
      recommended_action: { type: "wait", target_id: null, detail: "wait" },
      confidence: 80,
      reasoning: "x",
      cited_metrics: [],
    };
    const { generateObjectWithFallback } = await import("@/lib/ai/core/router");
    await runAnalystLlm({
      snapshot: FATIGUE_SNAP,
      passResults: [],
      thresholds: ENVELOPE.thresholds, // WRONG: should be the full ENVELOPE
    });
    const lastCall = generateObjectWithFallback.mock.calls.at(-1)[1];
    const thresholdSection = lastCall.prompt.split("## ACTIVE THRESHOLDS")[1]?.split("##")[0] || "";
    expect(thresholdSection).not.toMatch(/fatigue_frequency/);
    expect(thresholdSection).not.toMatch(/"mid":\s*4/);
  });
});
