import { describe, it, expect } from "vitest";
import { computeFunnelStates } from "../computeFunnelStates";

const SOURCE = { layer: "L3", layer_name: "blot_platform_exact", attribution_text: "Based on 47 similar Blot campaigns", evidence_link: null };
const BANDS = [
  { stage: "impression", low_pct: null, high_pct: null, source: SOURCE, confidence: "high", requires: [] },
  { stage: "hook",       low_pct: 25,   high_pct: 35,   source: SOURCE, confidence: "high", requires: [] },
  { stage: "click",      low_pct: 1.0,  high_pct: 2.0,  source: SOURCE, confidence: "high", requires: [] },
  { stage: "lpv",        low_pct: 80,   high_pct: 92,   source: SOURCE, confidence: "high", requires: ["pixel_installed"] },
  { stage: "atc",        low_pct: 8,    high_pct: 14,   source: SOURCE, confidence: "moderate", requires: ["pixel_installed", "shopify_or_woo_connected"] },
  { stage: "purchase",   low_pct: 25,   high_pct: 40,   source: SOURCE, confidence: "moderate", requires: ["pixel_installed", "capi_recommended"] },
];

const ALL_MEASURED = Object.fromEntries(BANDS.map((b) => [b.stage, { state: "measured" }]));

describe("computeFunnelStates — three granularities (master §11)", () => {
  it("returns the AnalyzerResult sub-shape with three arrays", () => {
    const r = computeFunnelStates({ bands: BANDS, observedCampaign: {}, measuredMap: ALL_MEASURED });
    expect(r).toHaveProperty("campaign_funnel_states");
    expect(r).toHaveProperty("ad_set_funnel_states");
    expect(r).toHaveProperty("ad_funnel_states");
  });

  it("campaign-level severity flips on observed value (within band → pass)", () => {
    const r = computeFunnelStates({
      bands: BANDS,
      observedCampaign: { hook_rate_pct: 30, ctr_pct: 1.5, lpv_per_click_pct: 85, atc_per_lpv_pct: 10, purchase_per_atc_pct: 30 },
      measuredMap: ALL_MEASURED,
    });
    const byStage = Object.fromEntries(r.campaign_funnel_states.map((s) => [s.stage, s]));
    expect(byStage.hook.state).toBe("pass");
    expect(byStage.click.state).toBe("pass");
    expect(byStage.purchase.state).toBe("pass");
  });

  it("severity 'critical' when observed < 0.7× low", () => {
    const r = computeFunnelStates({
      bands: BANDS,
      observedCampaign: { hook_rate_pct: 10 }, // way below low (25)
      measuredMap: ALL_MEASURED,
    });
    const hook = r.campaign_funnel_states.find((s) => s.stage === "hook");
    expect(hook.severity).toBe("critical");
    expect(hook.state).toBe("fail");
  });

  it("propagates source attribution into each campaign-level state", () => {
    const r = computeFunnelStates({
      bands: BANDS,
      observedCampaign: { hook_rate_pct: 30 },
      measuredMap: ALL_MEASURED,
    });
    const hook = r.campaign_funnel_states.find((s) => s.stage === "hook");
    expect(hook.source).toEqual(SOURCE);
    expect(hook.confidence).toBe("high");
  });

  it("unmeasured stage reports state=insufficient_signal + reason", () => {
    const measuredMap = { ...ALL_MEASURED, lpv: { state: "unmeasured", reason: "Pixel not connected" } };
    const r = computeFunnelStates({
      bands: BANDS,
      observedCampaign: { lpv_per_click_pct: 85 },
      measuredMap,
    });
    const lpv = r.campaign_funnel_states.find((s) => s.stage === "lpv");
    expect(lpv.state).toBe("insufficient_signal");
    expect(lpv.severity).toBe("unmeasured");
    expect(lpv.unmeasured_reason).toBe("Pixel not connected");
  });

  it("ad-set granularity: each slice produces N stage-rows", () => {
    const r = computeFunnelStates({
      bands: BANDS,
      observedCampaign: {},
      measuredMap: ALL_MEASURED,
      adSetSlices: [
        { adSetId: "as1", observedRates: { hook_rate_pct: 30 }, measuredMap: ALL_MEASURED },
        { adSetId: "as2", observedRates: { hook_rate_pct: 5 },  measuredMap: ALL_MEASURED },
      ],
    });
    expect(r.ad_set_funnel_states).toHaveLength(BANDS.length * 2);
    const as1Hook = r.ad_set_funnel_states.find((s) => s.ad_set_id === "as1" && s.stage === "hook");
    const as2Hook = r.ad_set_funnel_states.find((s) => s.ad_set_id === "as2" && s.stage === "hook");
    expect(as1Hook.severity).toBe("ok");
    expect(as2Hook.severity).toBe("critical");
  });

  it("ad granularity: static creatives skip the hook stage per master §5", () => {
    const r = computeFunnelStates({
      bands: BANDS,
      observedCampaign: {},
      measuredMap: ALL_MEASURED,
      adSlices: [
        { adId: "video1", creativeType: "video",  observedRates: { hook_rate_pct: 30 }, measuredMap: ALL_MEASURED },
        { adId: "static1", creativeType: "static", observedRates: { ctr_pct: 1.5 },     measuredMap: ALL_MEASURED },
      ],
    });
    const video = r.ad_funnel_states.filter((s) => s.ad_id === "video1");
    const stat  = r.ad_funnel_states.filter((s) => s.ad_id === "static1");
    expect(video.some((s) => s.stage === "hook")).toBe(true);
    expect(stat.some((s) => s.stage === "hook")).toBe(false);
    expect(stat).toHaveLength(BANDS.length - 1);
  });

  it("likely_consequence_of starts as null (applyLikelyConsequence fills it)", () => {
    const r = computeFunnelStates({ bands: BANDS, observedCampaign: {}, measuredMap: ALL_MEASURED });
    for (const s of r.campaign_funnel_states) expect(s.likely_consequence_of).toBeNull();
  });

  it("info_above (above-band) maps to state=pass", () => {
    const r = computeFunnelStates({
      bands: BANDS,
      observedCampaign: { hook_rate_pct: 38 }, // > high (35) but < high*1.3
      measuredMap: ALL_MEASURED,
    });
    const hook = r.campaign_funnel_states.find((s) => s.stage === "hook");
    expect(hook.severity).toBe("info_above");
    expect(hook.state).toBe("pass");
  });

  it("empty bands → empty state arrays", () => {
    const r = computeFunnelStates({ bands: [], observedCampaign: {} });
    expect(r.campaign_funnel_states).toEqual([]);
  });
});
