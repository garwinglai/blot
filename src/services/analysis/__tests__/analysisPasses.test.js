import { describe, it, expect } from "vitest";
import {
  pass0a,
  pass0b,
  pass1,
  pass2,
  pass3,
  pass4,
  pass5,
  pass6,
  pass7,
  pass8,
  makePassResult,
  readPath,
} from "../analysisPasses";

// ── Snapshot fixtures ────────────────────────────────────────────────────

const HEALTHY_SNAPSHOT = {
  plan_id: "plan-1",
  user_id: "user-1",
  campaign: {
    id: "c1",
    meta_campaign_id: "meta_c1",
    status: "active",
    name: "Acme campaign",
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
    video_3_sec_watched: 12000,
    video_thruplay_watched: 5000,
  },
  ad_sets: [
    { ad_set_id: "as1", impressions: 25000, clicks: 380, conversions: 25, spend_cents: 25000, revenue_cents: 125000, roas: 5.0 },
    { ad_set_id: "as2", impressions: 25000, clicks: 370, conversions: 15, spend_cents: 25000, revenue_cents: 75000, roas: 3.0 },
  ],
  ads: [
    {
      ad_id: "ad-1", ad_set_id: "as1", days_in_window: 7,
      impressions: 25000, clicks: 380, conversions: 25, spend_cents: 25000,
      ctr: 0.015, hook_rate: 0.25, frequency: 2.0, cpa_cents: 1000, roas: 5.0,
      effective_status: "ACTIVE",
    },
    {
      ad_id: "ad-2", ad_set_id: "as2", days_in_window: 7,
      impressions: 25000, clicks: 370, conversions: 15, spend_cents: 25000,
      ctr: 0.015, hook_rate: 0.22, frequency: 1.8, cpa_cents: 1667, roas: 3.0,
      effective_status: "ACTIVE",
    },
  ],
  pixel_health: {
    snapshot_date: "2026-05-20",
    emq_scores: { Purchase: 7.5, AddToCart: 7.0 },
    capi_coverage: { Purchase: 0.8 },
  },
  recent_outcomes: [],
};

// ── passShape ────────────────────────────────────────────────────────────

describe("makePassResult", () => {
  it("requires pass_name", () => {
    expect(() => makePassResult({})).toThrow(/pass_name/);
  });

  it("rejects unknown status", () => {
    expect(() => makePassResult({ pass_name: "p", status: "weird" })).toThrow(/status/);
  });

  it("normalizes findings (bad severity → 'info')", () => {
    const r = makePassResult({
      pass_name: "p",
      findings: [{ severity: "nope", detail: "x" }],
    });
    expect(r.findings[0].severity).toBe("info");
  });
});

describe("readPath", () => {
  it("walks nested paths", () => {
    expect(readPath({ a: { b: { c: 5 } } }, "a.b.c")).toBe(5);
  });

  it("supports numeric array indices", () => {
    expect(readPath({ arr: [10, 20, 30] }, "arr[1]")).toBe(20);
    expect(readPath({ ads: [{ x: 1 }] }, "ads[0].x")).toBe(1);
  });

  it("returns undefined for missing paths", () => {
    expect(readPath({}, "a.b")).toBeUndefined();
    expect(readPath(null, "a")).toBeUndefined();
  });
});

// ── Pass 0a — critical signals ───────────────────────────────────────────

describe("pass0a", () => {
  it("halts when snapshot is missing", async () => {
    const r = await pass0a({ snapshot: null });
    expect(r.status).toBe("halt");
    expect(r.halt_downstream).toBe(true);
  });

  it("returns healthy on a normal snapshot", async () => {
    const r = await pass0a({ snapshot: HEALTHY_SNAPSHOT });
    expect(r.status).toBe("healthy");
    expect(r.findings).toHaveLength(0);
  });

  it("halts when campaign status is 'error'", async () => {
    const snap = { ...HEALTHY_SNAPSHOT, campaign: { ...HEALTHY_SNAPSHOT.campaign, status: "error" } };
    const r = await pass0a({ snapshot: snap });
    expect(r.halt_downstream).toBe(true);
    expect(r.findings[0].severity).toBe("critical");
  });

  it("halts when zero impressions over 2+ days", async () => {
    const snap = {
      ...HEALTHY_SNAPSHOT,
      campaign: { ...HEALTHY_SNAPSHOT.campaign, impressions: 0, days_running: 3 },
    };
    const r = await pass0a({ snapshot: snap });
    expect(r.halt_downstream).toBe(true);
  });

  it("flags but does not halt when some ads disapproved", async () => {
    const snap = {
      ...HEALTHY_SNAPSHOT,
      ads: [
        { ...HEALTHY_SNAPSHOT.ads[0], effective_status: "AD_DISAPPROVED" },
        HEALTHY_SNAPSHOT.ads[1],
      ],
    };
    const r = await pass0a({ snapshot: snap });
    expect(r.halt_downstream).toBe(false);
    expect(r.findings.some((f) => f.detail.includes("1 of 2"))).toBe(true);
  });
});

// ── Pass 0b — stabilization gate ─────────────────────────────────────────

describe("pass0b", () => {
  it("halts when days_running < time_floor", async () => {
    const snap = { ...HEALTHY_SNAPSHOT, campaign: { ...HEALTHY_SNAPSHOT.campaign, days_running: 3 } };
    const r = await pass0b({ snapshot: snap, thresholds: { time_floor_days: { mid: 7 } } });
    expect(r.status).toBe("halt");
    expect(r.halt_downstream).toBe(true);
  });

  it("passes when days_running ≥ time_floor", async () => {
    const r = await pass0b({ snapshot: HEALTHY_SNAPSHOT, thresholds: { time_floor_days: { mid: 7 } } });
    expect(r.status).toBe("healthy");
    expect(r.halt_downstream).toBe(false);
  });

  it("uses default of 7 days when no thresholds passed", async () => {
    const snap = { ...HEALTHY_SNAPSHOT, campaign: { ...HEALTHY_SNAPSHOT.campaign, days_running: 4 } };
    const r = await pass0b({ snapshot: snap });
    expect(r.halt_downstream).toBe(true);
  });
});

// ── Pass 1 — account health ──────────────────────────────────────────────

describe("pass1", () => {
  it("returns healthy on a normal campaign", async () => {
    const r = await pass1({ snapshot: HEALTHY_SNAPSHOT });
    expect(r.status).toBe("healthy");
  });

  it("warns on very low impressions/day", async () => {
    const snap = { ...HEALTHY_SNAPSHOT, campaign: { ...HEALTHY_SNAPSHOT.campaign, impressions: 1000 } };
    const r = await pass1({ snapshot: snap });
    expect(r.status).toBe("flagged");
    expect(r.findings.some((f) => f.detail.match(/low delivery/i))).toBe(true);
  });

  it("warns on low CTR", async () => {
    const snap = { ...HEALTHY_SNAPSHOT, campaign: { ...HEALTHY_SNAPSHOT.campaign, ctr: 0.003 } };
    const r = await pass1({ snapshot: snap });
    expect(r.findings.some((f) => f.detail.match(/CTR/i))).toBe(true);
  });

  it("warns on zero conversions despite traffic", async () => {
    const snap = {
      ...HEALTHY_SNAPSHOT,
      campaign: { ...HEALTHY_SNAPSHOT.campaign, conversions: 0, impressions: 50000 },
    };
    const r = await pass1({ snapshot: snap });
    expect(r.findings.some((f) => f.detail.match(/0 conversions/i))).toBe(true);
  });
});

// ── Pass 2 — signal quality ──────────────────────────────────────────────

describe("pass2", () => {
  it("halts when EMQ very poor (< 4)", async () => {
    const snap = {
      ...HEALTHY_SNAPSHOT,
      pixel_health: { ...HEALTHY_SNAPSHOT.pixel_health, emq_scores: { Purchase: 3.0 } },
    };
    const r = await pass2({ snapshot: snap });
    expect(r.halt_downstream).toBe(true);
    expect(r.findings[0].severity).toBe("critical");
  });

  it("flags but does not halt on borderline EMQ", async () => {
    const snap = {
      ...HEALTHY_SNAPSHOT,
      pixel_health: { ...HEALTHY_SNAPSHOT.pixel_health, emq_scores: { Purchase: 5.0 } },
    };
    const r = await pass2({ snapshot: snap });
    expect(r.halt_downstream).toBe(false);
    expect(r.status).toBe("flagged");
  });

  it("flags low CAPI coverage", async () => {
    const snap = {
      ...HEALTHY_SNAPSHOT,
      pixel_health: { ...HEALTHY_SNAPSHOT.pixel_health, capi_coverage: { Purchase: 0.1 } },
    };
    const r = await pass2({ snapshot: snap });
    expect(r.findings.some((f) => f.detail.match(/CAPI/i))).toBe(true);
  });

  it("flags missing pixel health gracefully", async () => {
    const snap = { ...HEALTHY_SNAPSHOT, pixel_health: null };
    const r = await pass2({ snapshot: snap });
    expect(r.status).toBe("flagged");
    expect(r.halt_downstream).toBe(false);
  });
});

// ── Pass 3 — structure delivery ──────────────────────────────────────────

describe("pass3", () => {
  it("returns healthy when ad sets have enough conversions", async () => {
    const snap = {
      ...HEALTHY_SNAPSHOT,
      ad_sets: [{ ad_set_id: "as1", conversions: 60, spend_cents: 50000 }],
    };
    const r = await pass3({ snapshot: snap });
    expect(r.status).toBe("healthy");
  });

  it("warns when most ad sets are below learning-phase exit", async () => {
    const snap = {
      ...HEALTHY_SNAPSHOT,
      ad_sets: [
        { ad_set_id: "as1", conversions: 5, spend_cents: 10000 },
        { ad_set_id: "as2", conversions: 8, spend_cents: 10000 },
      ],
    };
    const r = await pass3({ snapshot: snap });
    expect(r.findings.some((f) => f.detail.match(/learning-phase/i))).toBe(true);
  });

  it("flags fragmentation when 4+ ad sets at <$5/day", async () => {
    const snap = {
      ...HEALTHY_SNAPSHOT,
      ad_sets: Array.from({ length: 5 }, (_, i) => ({
        ad_set_id: `as${i}`, conversions: 0, spend_cents: 1000, // ~$1.40/day across 7
      })),
    };
    const r = await pass3({ snapshot: snap });
    expect(r.findings.some((f) => f.detail.match(/consolidating/i))).toBe(true);
  });
});

// ── Pass 4 — funnel waterfall ────────────────────────────────────────────

describe("pass4", () => {
  it("returns healthy on a normal funnel", async () => {
    const r = await pass4({ snapshot: HEALTHY_SNAPSHOT });
    expect(r.status).toBe("healthy");
  });

  it("flags when LP→ATC rate is severely depressed", async () => {
    const snap = {
      ...HEALTHY_SNAPSHOT,
      funnel: { ...HEALTHY_SNAPSHOT.funnel, add_to_carts: 5 }, // 5/700 = 0.7% vs typical 8%
    };
    const r = await pass4({ snapshot: snap });
    expect(r.status).toBe("flagged");
    expect(r._worst_leak).toBe("atc_rate");
  });

  it("does not flag steps with insufficient volume", async () => {
    const snap = {
      ...HEALTHY_SNAPSHOT,
      funnel: {
        impressions: 50, link_clicks: 1, landing_page_views: 0,
        add_to_carts: 0, initiate_checkouts: 0, purchases: 0,
        video_3_sec_watched: 0, video_thruplay_watched: 0,
      },
    };
    const r = await pass4({ snapshot: snap });
    expect(r.findings).toHaveLength(0);
  });
});

// ── Pass 5 — leak diagnosis ──────────────────────────────────────────────

describe("pass5", () => {
  it("returns healthy when pass4 had no worst leak", async () => {
    const r = await pass5({ snapshot: HEALTHY_SNAPSHOT, pass4Result: { _worst_leak: null } });
    expect(r.status).toBe("healthy");
  });

  it("maps ctr leak to creative root cause", async () => {
    const r = await pass5({ snapshot: HEALTHY_SNAPSHOT, pass4Result: { _worst_leak: "ctr" } });
    expect(r.findings[0].detail).toMatch(/creative|hook|offer/i);
  });

  it("maps checkout_rate leak to checkout friction", async () => {
    const r = await pass5({ snapshot: HEALTHY_SNAPSHOT, pass4Result: { _worst_leak: "checkout_rate" } });
    expect(r.findings[0].detail).toMatch(/checkout/i);
  });
});

// ── Pass 6 — per-ad differentiation ──────────────────────────────────────

describe("pass6", () => {
  it("returns healthy when no thresholds breached", async () => {
    const r = await pass6({ snapshot: HEALTHY_SNAPSHOT, thresholds: {
      fatigue_frequency: { mid: 4.0 },
      kill_spend_multiplier: { mid: 3.0 },
      hook_failure_threshold: { mid: 0.1 },
      scale_roas_floor: { mid: 6.0 },
    }});
    expect(r.status).toBe("healthy");
  });

  it("flags ad with frequency above fatigue threshold", async () => {
    const snap = {
      ...HEALTHY_SNAPSHOT,
      ads: [{ ...HEALTHY_SNAPSHOT.ads[0], frequency: 5.0 }, HEALTHY_SNAPSHOT.ads[1]],
    };
    const r = await pass6({ snapshot: snap, thresholds: { fatigue_frequency: { mid: 4.0 } } });
    expect(r.findings.some((f) => f.evidence?.trigger === "fatigue_frequency")).toBe(true);
  });

  it("flags scale candidate when ROAS ≥ floor + ≥5 conversions", async () => {
    const r = await pass6({
      snapshot: HEALTHY_SNAPSHOT,
      thresholds: { scale_roas_floor: { mid: 4.0 } },
    });
    expect(r.findings.some((f) => f.evidence?.trigger === "scale_roas_floor")).toBe(true);
  });

  it("excludes ads recently verdicted (hysteresis)", async () => {
    const snap = {
      ...HEALTHY_SNAPSHOT,
      ads: [{ ...HEALTHY_SNAPSHOT.ads[0], frequency: 5.0 }],
      recent_outcomes: [{ ad_id: "ad-1", verdict: "killed" }],
    };
    const r = await pass6({ snapshot: snap, thresholds: { fatigue_frequency: { mid: 4.0 } } });
    expect(r.findings).toHaveLength(0);
  });

  it("excludes ads below time floor", async () => {
    const snap = {
      ...HEALTHY_SNAPSHOT,
      ads: [{ ...HEALTHY_SNAPSHOT.ads[0], days_in_window: 2, frequency: 5.0 }],
    };
    const r = await pass6({ snapshot: snap, thresholds: {
      fatigue_frequency: { mid: 4.0 },
      time_floor_days: { mid: 7 },
    } });
    expect(r.findings).toHaveLength(0);
  });
});

// ── Pass 7 — audience diagnosis ──────────────────────────────────────────

describe("pass7", () => {
  it("returns healthy with only one ad set", async () => {
    const snap = { ...HEALTHY_SNAPSHOT, ad_sets: [HEALTHY_SNAPSHOT.ad_sets[0]] };
    const r = await pass7({ snapshot: snap });
    expect(r.findings.some((f) => f.detail.match(/single ad set/i))).toBe(true);
  });

  it("flags wide ROAS spread between ad sets", async () => {
    const snap = {
      ...HEALTHY_SNAPSHOT,
      ad_sets: [
        { ad_set_id: "as1", spend_cents: 25000, conversions: 10, roas: 6.0 },
        { ad_set_id: "as2", spend_cents: 25000, conversions: 5, roas: 2.0 },
      ],
    };
    const r = await pass7({ snapshot: snap });
    expect(r.findings.some((f) => f.detail.match(/spread/i))).toBe(true);
  });

  it("flags spend concentration", async () => {
    const snap = {
      ...HEALTHY_SNAPSHOT,
      ad_sets: [
        { ad_set_id: "as1", spend_cents: 50000, conversions: 10, roas: 4.0 },
        { ad_set_id: "as2", spend_cents: 5000, conversions: 1, roas: 1.0 },
      ],
    };
    const r = await pass7({ snapshot: snap });
    expect(r.findings.some((f) => f.detail.match(/spend/i))).toBe(true);
  });
});

// ── Pass 8 — action recommendation ───────────────────────────────────────

describe("pass8", () => {
  it("returns 'resolve_critical' hint when pass0a halted with critical findings", async () => {
    const r = await pass8({
      priorResults: [
        {
          pass_name: "pass0a_critical_signals",
          findings: [{ severity: "critical", detail: "billing fail" }],
          halt_downstream: true,
        },
      ],
    });
    expect(r.findings[0].evidence?.hint_type).toBe("resolve_critical");
  });

  it("returns 'kill_ad' hint when pass6 flagged a strong kill candidate", async () => {
    const r = await pass8({
      priorResults: [
        {
          pass_name: "pass6_per_ad_differentiation",
          findings: [
            { target_id: "ad-3", evidence: { trigger: "kill_spend_multiplier" } },
          ],
        },
      ],
    });
    expect(r.findings[0].evidence?.hint_type).toBe("kill_ad");
    expect(r.findings[0].target_id).toBe("ad-3");
  });

  it("returns 'consolidate_audience' hint when pass7 shows wide spread", async () => {
    const r = await pass8({
      priorResults: [
        {
          pass_name: "pass7_audience_diagnosis",
          findings: [
            {
              evidence: { spread: 4.0, best_ad_set_id: "as1" },
            },
          ],
        },
      ],
    });
    expect(r.findings.some((f) => f.evidence?.hint_type === "consolidate_audience")).toBe(true);
  });

  it("returns 'fix_funnel_step' hint when no per-ad/audience hint applies", async () => {
    const r = await pass8({
      priorResults: [
        {
          pass_name: "pass4_funnel_waterfall",
          _worst_leak: "atc_rate",
        },
      ],
    });
    expect(r.findings[0].evidence?.hint_type).toBe("fix_funnel_step");
  });
});
