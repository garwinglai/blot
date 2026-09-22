import { describe, it, expect } from "vitest";
import { buildCompleteness, describeMissing } from "../completeness";
import { optimizationEventOptions } from "../resolveOptimization";

// A finished ad needs angle + asset + cta + copy (cohortDraftShape's
// REQUIRED_FOR_COMPLETE). Anything less and the ad reports what it's short of.
const completeAd = (ad_index, ad_set_index = 0) => ({
  ad_index,
  ad_set_index,
  angle: { label: "Speed" },
  asset_id: "11111111-1111-1111-1111-111111111111",
  cta: "SHOP_NOW",
  copy: { primary_texts: [{ text: "hi" }], headlines: [{ text: "yo" }] },
  landing_url: "https://shop.example.com/speed",
});

const adSet = (overrides = {}) => ({
  role: "prospecting",
  optimization_event: "PURCHASE",
  targeting: { geo_locations: { countries: ["US"] } },
  ...overrides,
});

const plan = (overrides = {}) => ({
  plan_version: "5.0",
  objective: "OUTCOME_SALES",
  daily_budget_cents: 2500,
  schedule: { start_date: "2026-09-01", duration_days: 14 },
  product_focus: { name: "Speed Kit", landing_url: "https://shop.example.com/speed" },
  campaigns: [{ objective: "OUTCOME_SALES", ad_sets: [adSet()] }],
  ...overrides,
});

describe("buildCompleteness", () => {
  it("a filled plan with one finished ad is ok", () => {
    const r = buildCompleteness({ planData: plan(), creatives: [completeAd(0)] });
    expect(r.ok).toBe(true);
    expect(r.campaign.missing).toEqual([]);
    expect(r.adSets[0].missing).toEqual([]);
    expect(r.ads[0].missing).toEqual([]);
  });

  it("no plan data is not ok", () => {
    expect(buildCompleteness({ planData: null }).ok).toBe(false);
  });

  it("a plan with no ad sets is not ok — there is nothing to launch", () => {
    const r = buildCompleteness({ planData: plan({ campaigns: [{ objective: "OUTCOME_SALES", ad_sets: [] }] }) });
    expect(r.ok).toBe(false);
    expect(r.adSets).toEqual([]);
  });

  describe("campaign level", () => {
    it("flags a missing budget", () => {
      const r = buildCompleteness({
        planData: plan({ daily_budget_cents: 0, budget_cents: 0 }),
        creatives: [completeAd(0)],
      });
      expect(r.campaign.missing.map((m) => m.key)).toEqual(["budget"]);
      expect(r.ok).toBe(false);
    });

    it("accepts a lifetime budget", () => {
      const r = buildCompleteness({
        planData: plan({ daily_budget_cents: 0, budget_period: "lifetime", lifetime_budget_cents: 50000 }),
        creatives: [completeAd(0)],
      });
      expect(r.campaign.missing).toEqual([]);
    });

    it("flags a missing objective", () => {
      const r = buildCompleteness({
        planData: plan({ objective: null, campaigns: [{ ad_sets: [adSet()] }] }),
        creatives: [completeAd(0)],
      });
      expect(r.campaign.missing.map((m) => m.key)).toContain("objective");
    });

    /**
     * ⚠️ THE SCHEDULE IS AN AD SET GAP, NOT A CAMPAIGN ONE. Meta keeps start and end on the
     * ad set and derives the campaign's from them, so the campaign page shows a read-only
     * rollup — and flagging a field there would put a "Needs your input" mark on a row with
     * no control on it, and a ⚠ in the nav tree pointing at a page with nothing to fix.
     */
    it("flags a schedule with neither a start date nor a duration on the AD SET", () => {
      const r = buildCompleteness({ planData: plan({ schedule: {} }), creatives: [completeAd(0)] });
      expect(r.campaign.missing.map((m) => m.key)).toEqual([]);
      expect(r.adSets[0].missing.map((m) => m.key)).toContain("schedule");
    });

    it("an ad set with its own dates is complete even when the plan has none", () => {
      const r = buildCompleteness({
        planData: plan({ schedule: {}, campaigns: [{ objective: "OUTCOME_SALES", ad_sets: [adSet({ schedule: { start_date: "2026-11-01", duration_days: 14 } })] }] }),
        creatives: [completeAd(0)],
      });
      expect(r.adSets[0].missing.map((m) => m.key)).not.toContain("schedule");
    });

    it("a duration with no start date IS a schedule — campaigns start when you launch", () => {
      const r = buildCompleteness({
        planData: plan({ schedule: { duration_days: 14 } }),
        creatives: [completeAd(0)],
      });
      expect(r.campaign.missing).toEqual([]);
      expect(r.adSets[0].missing.map((m) => m.key)).not.toContain("schedule");
    });
  });

  describe("ad set level", () => {
    it("flags an ad set nobody chose a region for", () => {
      // ⚠️ pickCurrentCountry falls back to "US", so using it here would mean
      // this check could never fail — a manual draft would silently target the States.
      const r = buildCompleteness({
        planData: plan({ campaigns: [{ objective: "OUTCOME_SALES", ad_sets: [adSet({ targeting: {} })] }] }),
        creatives: [completeAd(0)],
      });
      expect(r.adSets[0].missing.map((m) => m.key)).toEqual(["geo"]);
      expect(r.ok).toBe(false);
    });

    it("reads geo off targeting_core as well as targeting", () => {
      const r = buildCompleteness({
        planData: plan({
          campaigns: [{
            objective: "OUTCOME_SALES",
            ad_sets: [adSet({ targeting: {}, targeting_core: { geo_locations: { countries: ["CA"] } } })],
          }],
        }),
        creatives: [completeAd(0)],
      });
      expect(r.adSets[0].missing).toEqual([]);
    });

    it("flags a missing conversion event when the objective has more than one", () => {
      const r = buildCompleteness({
        planData: plan({
          campaigns: [{ objective: "OUTCOME_SALES", ad_sets: [adSet({ optimization_event: null })] }],
        }),
        creatives: [completeAd(0)],
      });
      expect(r.adSets[0].missing.map((m) => m.key)).toEqual(["optimization_event"]);
    });

    // The gate here is the SAME expression PlanAdSetCard uses to decide whether
    // to render the conversion-event row. Every objective currently has more
    // than one legal event, so the row always shows and the check always
    // applies — but if a single-event objective is ever added, the tree must not
    // demand a field the page gives you no way to fill in.
    it("asks for a conversion event exactly when the ad set card offers the row", () => {
      for (const objective of [
        "OUTCOME_SALES", "OUTCOME_LEADS", "OUTCOME_TRAFFIC", "OUTCOME_AWARENESS", "OUTCOME_ENGAGEMENT",
      ]) {
        const rowIsOffered = optimizationEventOptions(objective).length > 1;
        const r = buildCompleteness({
          planData: plan({
            objective,
            campaigns: [{ objective, ad_sets: [adSet({ optimization_event: null, conversion_location: "WEBSITE" })] }],
          }),
          creatives: [completeAd(0)],
        });
        const asks = r.adSets[0].missing.some((m) => m.key === "optimization_event");
        expect(asks, objective).toBe(rowIsOffered);
      }
    });

    it("flags an ad set with no finished ad", () => {
      const twoSets = plan({
        campaigns: [{ objective: "OUTCOME_SALES", ad_sets: [adSet(), adSet()] }],
      });
      const r = buildCompleteness({ planData: twoSets, creatives: [completeAd(0, 0)] });
      expect(r.adSets[0].missing).toEqual([]);
      expect(r.adSets[1].missing.map((m) => m.key)).toEqual(["ads"]);
      expect(r.ok).toBe(false);
    });

    it("a retention set is covered without ads of its own — it reuses the pool", () => {
      const withRetention = plan({
        campaigns: [{ objective: "OUTCOME_SALES", ad_sets: [adSet(), adSet({ role: "retention" })] }],
      });
      const r = buildCompleteness({ planData: withRetention, creatives: [completeAd(0, 0)] });
      expect(r.adSets[1].missing).toEqual([]);
      expect(r.ok).toBe(true);
    });

    it("flags a leads ad set where nobody picked a destination", () => {
      // getAdSetDestination resolves INSTANT_FORM for everything by default, so
      // an explicit-signal check is the only way this can read as unanswered.
      const leads = plan({
        objective: "OUTCOME_LEADS",
        campaigns: [{ objective: "OUTCOME_LEADS", ad_sets: [adSet({ optimization_event: "LEAD" })] }],
      });
      const r = buildCompleteness({ planData: leads, creatives: [completeAd(0)] });
      expect(r.adSets[0].missing.map((m) => m.key)).toContain("destination");
    });

    it("accepts a leads ad set with an explicit destination", () => {
      const leads = plan({
        objective: "OUTCOME_LEADS",
        campaigns: [{
          objective: "OUTCOME_LEADS",
          ad_sets: [adSet({ optimization_event: "LEAD", conversion_location: "WEBSITE" })],
        }],
      });
      const r = buildCompleteness({ planData: leads, creatives: [completeAd(0)] });
      expect(r.adSets[0].missing.map((m) => m.key)).not.toContain("destination");
    });
  });

  describe("ad level", () => {
    it("names every row an empty ad is short of", () => {
      const r = buildCompleteness({ planData: plan(), creatives: [{ ad_index: 0, ad_set_index: 0 }] });
      expect(r.ads[0].missing.map((m) => m.key).sort()).toEqual(["angle", "asset", "copy", "cta", "landing_url"]);
    });

    it("copy needs both a primary text and a headline", () => {
      const halfWritten = { ...completeAd(0), copy: { primary_texts: [{ text: "hi" }], headlines: [] } };
      const r = buildCompleteness({ planData: plan(), creatives: [halfWritten] });
      expect(r.ads[0].missing.map((m) => m.key)).toEqual(["copy"]);
    });

    it("an Instant Form ad needs a privacy policy before it can run", () => {
      const leads = plan({
        objective: "OUTCOME_LEADS",
        campaigns: [{
          objective: "OUTCOME_LEADS",
          ad_sets: [adSet({ optimization_event: "LEAD", conversion_location: "INSTANT_FORM" })],
        }],
      });
      const r = buildCompleteness({ planData: leads, creatives: [completeAd(0)] });
      expect(r.ads[0].missing.map((m) => m.key)).toEqual(["lead_form"]);

      const withPolicy = buildCompleteness({
        planData: { ...leads, lead_form_spec: { privacy_policy_url: "https://x.com/privacy" } },
        creatives: [completeAd(0)],
      });
      expect(withPolicy.ads[0].missing).toEqual([]);
    });

    it("a website ad set's ads are not asked for a form", () => {
      const leads = plan({
        objective: "OUTCOME_LEADS",
        campaigns: [{
          objective: "OUTCOME_LEADS",
          ad_sets: [adSet({ optimization_event: "LEAD", conversion_location: "WEBSITE" })],
        }],
      });
      const r = buildCompleteness({ planData: leads, creatives: [completeAd(0)] });
      expect(r.ads[0].missing).toEqual([]);
    });
  });

  // Meta won't launch a sales ad without a page. The link is the ad's Destination, and nothing
  // stands in for an empty one: not the product page, not the business homepage.
  describe("destination", () => {
    const noLink = (i) => ({ ...completeAd(i), landing_url: null });

    it("marks a sales ad with an empty Destination unfinished, even when the product has a page", () => {
      const r = buildCompleteness({ planData: plan(), creatives: [noLink(0)] });
      expect(r.ads[0].missing).toEqual([{ key: "landing_url", label: "Destination" }]);
      expect(r.ok).toBe(false);
    });

    it("doesn't ask an awareness ad for one", () => {
      const awareness = plan({ objective: "OUTCOME_AWARENESS", campaigns: [{ objective: "OUTCOME_AWARENESS", ad_sets: [adSet({ optimization_event: "REACH" })] }] });
      const r = buildCompleteness({ planData: awareness, creatives: [noLink(0)] });
      expect(r.ads[0].missing).toEqual([]);
    });
  });
});

describe("describeMissing", () => {
  it("names the level and the fields, one line per gap", () => {
    const r = buildCompleteness({
      planData: plan({ schedule: {}, campaigns: [{ objective: "OUTCOME_SALES", ad_sets: [adSet({ optimization_event: null })] }] }),
      creatives: [{ ad_index: 0, ad_set_index: 0, angle: { label: "Speed" }, cta: "SHOP_NOW", copy: { primary_texts: [{ text: "hi" }], headlines: [{ text: "yo" }] } }],
    });
    const lines = describeMissing(r);
    // The schedule is the ad set's gap now, so the ad set is the first level with one.
    expect(lines[0]).toContain("Ad set 1");
    expect(lines[0]).toContain("Schedule");
    expect(lines[0]).toContain("Conversion event");
    expect(lines[1]).toContain("Ad 1");
    expect(lines[1]).toContain("Media");
  });

  it("says nothing when nothing is missing", () => {
    const r = buildCompleteness({ planData: plan(), creatives: [completeAd(0)] });
    expect(describeMissing(r)).toEqual([]);
  });
});

describe("ad set budgets (ABO)", () => {
  const abo = (adSets) => plan({
    budget_level: "adset",
    campaigns: [{ objective: "OUTCOME_SALES", budget_level: "adset", ad_sets: adSets }],
  });

  // ⚠️ PUSH ONLY FINDS THIS OUT AFTER IT HAS CREATED THE CAMPAIGN ON META. The
  // draft has to say it first, in the tree, next to the ad set that is short.
  it("flags an ad set that has no budget of its own", () => {
    const out = buildCompleteness({ planData: abo([adSet()]), creatives: [completeAd(0)] });
    expect(out.adSets[0].missing.map((m) => m.key)).toContain("budget");
    expect(out.ok).toBe(false);
  });

  it("is satisfied once every ad set has an amount", () => {
    const out = buildCompleteness({ planData: abo([adSet({ budget_cents: 2500 })]), creatives: [completeAd(0)] });
    expect(out.adSets[0].missing).toEqual([]);
  });

  it("asks nothing of an ad set under a campaign budget", () => {
    const out = buildCompleteness({ planData: plan(), creatives: [completeAd(0)] });
    expect(out.adSets[0].missing.map((m) => m.key)).not.toContain("budget");
  });
});
