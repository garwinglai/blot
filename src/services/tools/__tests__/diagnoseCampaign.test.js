import { describe, it, expect, vi, beforeEach } from "vitest";

/**
 * ⚠️ THIS SUITE EXISTS BECAUSE THE CAMPAIGN TOOL SHIPPED BROKEN TWICE. Both
 * failures were inside prompt assembly — the kind of thing every unit test around
 * it mocked straight past — and both surfaced as "your analysis failed" to a
 * person who had just spent their one free run. So the router and storage are the
 * ONLY things mocked here. gatherFacts, campaignShapeFacts, validateCampaignInput,
 * parseMetaCsv, identityPromptBlock and META_BEST_PRACTICES all run for real,
 * because the prompt is what keeps breaking.
 */

const generateObjectWithFallback = vi.fn();
const download = vi.fn();

vi.mock("@/lib/ai/core/router", () => ({ generateObjectWithFallback }));
vi.mock("@/services/database/admin", () => ({
  createAdminClient: () => ({ storage: { from: () => ({ download }) } }),
}));

const { diagnoseCampaign } = await import("../diagnoseCampaign");

const CSV = [
  "Campaign name,Amount spent (USD),Impressions,Link clicks,Website purchases,Website purchases conversion value,Frequency",
  '"Prospecting | US, CA",2100.00,300000,3000,70,4200.00,2.10',
  "",
].join("\n");

const ANALYSIS = {
  findings: [
    { issue: "Cost per purchase is drifting up.", fix: "Consolidate the ad sets.", action: "Consolidate to one ad set", severity: "important" },
    { issue: "Frequency is climbing past 2.", fix: "Add two new angles.", action: "Add two new creative angles", severity: "minor" },
  ],
  working: ["Click through rate is holding at 1 percent."],
  summary: "It is delivering steadily and the click rate is fine.",
  verdict: "fix_first",
};

const TYPED = { days_running: 21, daily_budget: 100, budget_level: "abo", ad_sets: 5, ads: 10 };
const INPUT = { objective: "sales", metrics: TYPED, source: "csv" };
const IDENTITY = { name: "Acme", one_liner: "We sell serum.", source_url: "https://acme.com" };

beforeEach(() => {
  generateObjectWithFallback.mockReset();
  download.mockReset();
  download.mockResolvedValue({ data: { text: async () => CSV }, error: null });
  // parseMetaCsv asks the `fast` tier to map unknown headers; the analysis runs
  // on the `analysis` tier. One mock, keyed on which.
  generateObjectWithFallback.mockImplementation(async (tier) =>
    tier === "analysis" ? { object: ANALYSIS } : { object: { columns: [] } },
  );
});

describe("diagnoseCampaign", () => {
  /**
   * ⚠️ THE REGRESSION THIS WAS WRITTEN FOR. `META_BEST_PRACTICES` is a STRING —
   * metaBestPractices.js ends its array literal with `.join("\n")` — and calling
   * `.join()` on it threw inside prompt assembly, killing every campaign run and
   * recording each one as a failed analysis.
   */
  it("assembles the prompt and returns a read", async () => {
    const out = await diagnoseCampaign({ input: INPUT, identity: IDENTITY, uploadPath: "x.csv" });

    expect(out.status).toBe("ok");
    expect(out.error).toBeNull();
    expect(out.verdict).toBe("fix_first");
    expect(out.findings).toHaveLength(2);
  });

  it("sends Meta's current best practice into the prompt as prose", async () => {
    await diagnoseCampaign({ input: INPUT, identity: IDENTITY, uploadPath: "x.csv" });

    const { prompt } = generateObjectWithFallback.mock.calls.find(([tier]) => tier === "analysis")[1];
    expect(typeof prompt).toBe("string");
    expect(prompt).toContain("learning phase");
    // The whole block, not "[object Object]" or a comma-joined array.
    expect(prompt).not.toContain("[object Object]");
  });

  it("does the arithmetic itself and hands the model the answers", async () => {
    await diagnoseCampaign({ input: INPUT, identity: IDENTITY, uploadPath: "x.csv" });

    const { prompt } = generateObjectWithFallback.mock.calls.find(([tier]) => tier === "analysis")[1];
    // $2100 over 70 purchases. The model must never be left to divide.
    expect(prompt).toContain('"cost_per_result": 30');
    expect(prompt).toContain('"learning_bar": 50');
  });

  it("carries the numbers into the result so the report can show its working", async () => {
    const out = await diagnoseCampaign({ input: INPUT, identity: IDENTITY, uploadPath: "x.csv" });
    expect(out.numbers.cost_per_result).toBe(30);
    expect(out.numbers.results_total).toBe(70);
    // No economics are collected any more, so there is no profit verdict to give.
    expect(out.numbers.profitable).toBeNull();
  });

  /**
   * ⚠️ EVERY FAILURE PATH RETURNS A RENDERABLE SHAPE. A result without a
   * `findings` array crashed the public report page on `findings.length`, so the
   * contract is that these always carry one.
   */
  it("returns a renderable result when the CSV cannot be read", async () => {
    download.mockResolvedValue({ data: null, error: { message: "gone" } });
    const out = await diagnoseCampaign({ input: INPUT, identity: IDENTITY, uploadPath: "x.csv" });

    expect(out.status).toBe("unreadable");
    expect(out.error).toBeTruthy();
    expect(Array.isArray(out.findings)).toBe(true);
  });

  it("returns a renderable result when the model call throws", async () => {
    generateObjectWithFallback.mockImplementation(async (tier) => {
      if (tier === "analysis") throw new Error("upstream down");
      return { object: { columns: [] } };
    });
    const out = await diagnoseCampaign({ input: INPUT, identity: IDENTITY, uploadPath: "x.csv" });

    expect(out.status).toBe("unreadable");
    expect(Array.isArray(out.findings)).toBe(true);
  });

  it("refuses a submission whose typed numbers are missing, before spending", async () => {
    const out = await diagnoseCampaign({
      input: { ...INPUT, metrics: { ...TYPED, daily_budget: "" } },
      identity: IDENTITY,
      uploadPath: "x.csv",
    });

    expect(out.status).toBe("unreadable");
    expect(out.error).toContain("Daily budget");
    expect(generateObjectWithFallback).not.toHaveBeenCalledWith("analysis", expect.anything());
  });

  /**
   * ⚠️ THE FALSE ALARM THIS EXISTS TO STOP. A 14-day leads campaign whose export
   * had no page-view column was told, as its single most urgent finding, that
   * "the pixel is not recording any page views, so every dollar spent after the
   * click is untracked" — about an ad account Blot has never been connected to.
   * `m.landing_page_views || 0` turned an absent column into a measured zero,
   * gatherFacts correctly read 86 clicks against 0 views as a 100% loss, and the
   * model reported the fabrication. Absent has to stay absent.
   */
  describe("a column the export did not carry", () => {
    const LEADS = {
      objective: "leads",
      source: "csv",
      metrics: { days_running: 14, daily_budget: 50, budget_level: "cbo", ad_sets: 1, ads: 1 },
    };
    const NO_LPV = [
      "Campaign name,Amount spent (USD),Impressions,Link clicks,Leads,Frequency",
      "Leads | US,200.00,2592,86,26,1.99",
      "",
    ].join("\n");

    beforeEach(() => {
      download.mockResolvedValue({ data: { text: async () => NO_LPV }, error: null });
    });

    it("never claims the clicks were lost on the way to the page", async () => {
      await diagnoseCampaign({ input: LEADS, identity: IDENTITY, uploadPath: "x.csv" });
      const { prompt } = generateObjectWithFallback.mock.calls.find(([tier]) => tier === "analysis")[1];

      // The fact sheet must carry no arrival loss at all, rather than a 100% one.
      expect(prompt).toContain('"page_arrival": null');
      expect(prompt).not.toContain('"lost_pct": 100');
    });

    it("tells the model it cannot see the pixel and must not judge tracking", async () => {
      await diagnoseCampaign({ input: LEADS, identity: IDENTITY, uploadPath: "x.csv" });
      const { prompt } = generateObjectWithFallback.mock.calls.find(([tier]) => tier === "analysis")[1];

      expect(prompt).toContain("NEVER diagnose the pixel");
      expect(prompt).toContain("It is UNKNOWN, never zero");
    });
  });

  it("runs without a business identity rather than refusing", async () => {
    // The identity read is context and is allowed to fail; it must not cost the
    // analysis the visitor already paid a free run for.
    const out = await diagnoseCampaign({ input: INPUT, identity: null, uploadPath: "x.csv" });
    expect(out.status).toBe("ok");
  });
});
