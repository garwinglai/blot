import { describe, it, expect, vi } from "vitest";

vi.mock("@/services/tavily", () => ({ getTavilyClient: vi.fn() }));
vi.mock("@/lib/billing/credits", () => ({ recordWebSearchUsage: vi.fn() }));
vi.mock("@/lib/ai/core/router", () => ({ generateObjectWithFallback: vi.fn() }));
vi.mock("../funnelEstimateCache", () => ({ canonicalBucket: vi.fn(), computeCacheKey: vi.fn(), readCache: vi.fn(), writeCache: vi.fn() }));

const { keepGroundedSources, __test__ } = await import("../funnelEstimatorGrounded");
const { getTavilyClient } = await import("@/services/tavily");

const metric = (sources) => ({ low: 1, mid: 2, high: 3, confidence: "moderate", sources });
const fetched = ["https://www.wordstream.com/blog/facebook-ads-benchmarks", "https://databox.com/meta-benchmarks"];

describe("keepGroundedSources", () => {
  /** A citation to a page nobody fetched is the model's memory with a link on it. */
  it("keeps only citations to pages that were fetched, and declines when a metric is left unbacked", () => {
    const out = keepGroundedSources({
      declined: false,
      cpm_cents: metric([{ name: "WordStream", year: 2026, url: "https://www.wordstream.com/blog/facebook-ads-benchmarks/" }]),
      ctr_pct: metric([{ name: "Databox", year: 2026, url: "https://databox.com/meta-benchmarks" }, { name: "Remembered", year: 2025, url: "https://example.com/not-fetched" }]),
      cvr_pct: metric([{ name: "Unbounce", year: 2025 }]),
    }, fetched);
    expect(out.cpm_cents.sources).toHaveLength(1);
    expect(out.ctr_pct.sources.map((s) => s.name)).toEqual(["Databox"]);
    expect(out.cvr_pct).toBeNull();
    expect(out).toMatchObject({ declined: true, decline_reason: "The fetched pages didn't back CVR." });
  });

  it("passes an estimate whose every metric cites a fetched page", () => {
    const cite = [{ name: "Databox", year: 2026, url: fetched[1] }];
    const out = keepGroundedSources({ declined: false, cpm_cents: metric(cite), ctr_pct: metric(cite), cvr_pct: metric(cite) }, fetched);
    expect(out.declined).toBe(false);
  });
});

describe("buildBenchmarkQuery", () => {
  /** Pricing sends LEAD and cold, and a subscription isn't an online store. */
  it("searches a SaaS lead campaign as lead generation to a cold audience, without store terms", () => {
    const q = __test__.buildBenchmarkQuery({
      product: { industry: "Technology & SaaS", type: "subscription", price_cents: 5900 },
      intent: { planned_audience_role: "cold", planned_optimization_event: "LEAD", current_iso_date: "2026-09-16" },
    });
    expect(q).toContain("lead generation");
    expect(q).toContain("cold prospecting");
    expect(q).not.toContain("DTC");
    expect(q).toContain("2026");
  });

  it("keeps price anchors for a physical product", () => {
    const q = __test__.buildBenchmarkQuery({ product: { industry: "Fashion", type: "physical_product", price_cents: 9800 }, intent: { planned_optimization_event: "PURCHASE" } });
    expect(q).toContain("$100+ AOV DTC");
    expect(q).toContain("purchase conversion");
  });
});

describe("fetchBenchmarkSources", () => {
  /** days only filters news; publishedDate is what the SDK returns. */
  it("bounds recency with startDate and reads the published date the SDK returns", async () => {
    const search = vi.fn(async () => ({ results: [{ title: "Meta benchmarks", url: "https://databox.com/meta-benchmarks", content: "CPM $12", publishedDate: "2026-03-01" }] }));
    getTavilyClient.mockReturnValue({ search });
    const out = await __test__.fetchBenchmarkSources({ query: "q", recencyMonths: 9 });
    expect(search.mock.calls[0][1]).toMatchObject({ startDate: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) });
    expect(search.mock.calls[0][1]).not.toHaveProperty("days");
    expect(out[0]).toMatchObject({ published: "2026-03-01", authority_score: 50 });
  });
});
