import { describe, it, expect, vi } from "vitest";

vi.mock("@/services/tavily", () => ({ getTavilyClient: vi.fn() }));
vi.mock("@/lib/billing/credits", () => ({ recordWebSearchUsage: vi.fn() }));
vi.mock("@/lib/ai/core/router", () => ({ generateObjectWithFallback: vi.fn() }));
vi.mock("../funnelEstimateCache", async (importOriginal) => ({ ...(await importOriginal()), canonicalBucket: vi.fn(), computeCacheKey: vi.fn(), readCache: vi.fn(), writeCache: vi.fn() }));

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

describe("buildBenchmarkQueries", () => {
  /** Pricing sends LEAD, and a subscription isn't an online store. */
  it("searches a SaaS lead campaign for lead costs and lead conversion rates, without store terms", () => {
    const q = __test__.buildBenchmarkQueries({
      product: { industry: "Technology & SaaS", type: "subscription", price_cents: 5900 },
      intent: { planned_audience_role: "cold", planned_optimization_event: "LEAD", current_iso_date: "2026-09-16" },
    });
    expect(q.cost).toBe("Facebook Meta ads benchmarks 2026 Technology & SaaS CPM CTR cost per lead");
    expect(q.conversion).toBe("Facebook ads lead generation lead conversion rate benchmark Technology & SaaS subscription 2026");
    expect(`${q.cost} ${q.conversion}`).not.toMatch(/DTC|ecommerce/);
  });

  it("anchors a physical product's conversion search on its price tier", () => {
    const q = __test__.buildBenchmarkQueries({ product: { industry: "Fashion", type: "physical_product", price_cents: 9800 }, intent: { planned_optimization_event: "PURCHASE", current_iso_date: "2026-01-02" } });
    expect(q.conversion).toBe("Facebook ads purchase conversion rate benchmark Fashion ecommerce 2026");
  });
});

describe("fetchBenchmarkSources", () => {
  /** Live 2026-09-16: an allow-list dropped all 8 relevant pages. Publishers first, then the open web, nothing dropped. */
  it("searches publishers first, opens up when they're thin, and keeps every page with its full excerpt", async () => {
    const search = vi.fn()
      .mockResolvedValueOnce({ results: [{ title: "WordStream 2025", url: "https://www.wordstream.com/benchmarks", content: "x".repeat(1500), score: 0.8 }] })
      .mockResolvedValueOnce({ results: [
        { title: "Blog", url: "https://owlclaw.com/meta-benchmarks", content: "CTR 1.59%", score: 0.9 },
        { title: "WordStream 2025", url: "https://www.wordstream.com/benchmarks", content: "dup", score: 0.8 },
      ] });
    getTavilyClient.mockReturnValue({ search });
    const out = await __test__.fetchBenchmarkSources({ query: "q" });
    expect(search.mock.calls[0][1]).toMatchObject({ includeDomains: expect.arrayContaining(["wordstream.com", "localiq.com"]) });
    expect(search.mock.calls[1][1]).not.toHaveProperty("includeDomains");
    expect(out.map((r) => r.url)).toEqual(["https://www.wordstream.com/benchmarks", "https://owlclaw.com/meta-benchmarks"]);
    expect(out[0].snippet).toHaveLength(1500);
    expect(out[1]).toMatchObject({ authority_score: 30 });
  });
});

/** Awareness and engagement are priced from CPM and one rate of their own, never a click funnel. */
describe("attention objectives", () => {
  const src = [{ name: "WordStream", year: 2026, url: fetched[0] }];
  it("needs only CPM and frequency for an awareness estimate", () => {
    const out = keepGroundedSources({ declined: false, cpm_cents: metric(src), frequency: metric(src), ctr_pct: null, cvr_pct: null }, fetched, ["cpm", "frequency"]);
    expect(out.declined).toBe(false);
    expect(out.frequency.sources).toHaveLength(1);
  });

  it("declines when the rate it is built from is unbacked", () => {
    const out = keepGroundedSources({ declined: false, cpm_cents: metric(src), engagement_rate_pct: metric([{ name: "Memory", year: 2026, url: "https://nowhere.example" }]) }, fetched, ["cpm", "engagement"]);
    expect(out.declined).toBe(true);
    expect(out.decline_reason).toMatch(/ENGAGEMENT/);
  });

  it("searches for frequency on reach and for engagement rate on engagement", () => {
    const q = (event) => __test__.buildBenchmarkQueries({ product: { industry: "Beauty" }, intent: { planned_optimization_event: event, current_iso_date: "2026-09-28" } });
    expect(q("REACH").conversion).toMatch(/frequency benchmark/);
    expect(q("POST_ENGAGEMENT").conversion).toMatch(/engagement rate per impression benchmark/);
  });
});
