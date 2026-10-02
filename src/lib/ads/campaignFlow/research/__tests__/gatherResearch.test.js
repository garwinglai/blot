import { describe, it, expect, vi } from "vitest";

vi.mock("@/lib/ads/business/priceCampaign", async (orig) => {
  const real = await orig();
  return {
    ...real,
    priceCampaign: vi.fn(async (args) => real.priceCampaign({
      ...args,
      engines: {
        // The real funnel engine opens and closes the benchmark row around its web lookup.
        funnel: async ({ progress }) => {
          progress?.start();
          await new Promise((r) => setTimeout(r, 5));
          progress?.done({ basis: "recalled" });
          return { projected_cpa_cents: 4000, range: { low: 3200, mid: 4000, high: 4800 }, confidence: "low", sources: {} };
        },
        history: async ({ research }) => ({ cents: research.mid, confidence: "low", weighted_toward: "category_research" }),
      },
    })),
  };
});

import { gatherResearch } from "../gatherResearch";
import { normalizeIntake } from "../researchRecord";

const BLOT = { id: "p1", title: "Blot", product_type: "subscription", price_cents: 5900, margin_percent: 75, product_url: "https://blot.dev" };
const INTEGRATION = { id: "i1", ad_account_id: "act_1", metadata: { ad_account_name: "Blot Ads Manager" } };

function fakeReaders(overrides = {}) {
  return {
    loadProduct: vi.fn(async () => BLOT),
    resolveAccount: vi.fn(async () => ({ integration: INTEGRATION, accounts: [], needsChoice: false })),
    loadMarket: vi.fn(async () => ({ tax: null, brandRecognition: "unknown", statedLtvCents: null })),
    readPage: vi.fn(async () => ({ audit: { status: "ok", url: "https://blot.dev", findings: [{ issue: "No proof above the fold" }] }, reused: true })),
    readPixel: vi.fn(async () => ({ choice: { state: "read" }, volumes: { LEAD: 30 } })),
    loadPastAdSets: vi.fn(async () => [{ ad_set_id: "s1", campaign_id: "c1", campaign_objective: "OUTCOME_LEADS", performance: { spend_cents: 34547, conversions: 1 } }]),
    matchRelevance: vi.fn(async () => null),
    loadProductNames: vi.fn(async () => null),
    loadPriorKnowledge: vi.fn(async () => null),
    ...overrides,
  };
}

const BRAND_KIT = { industry: "Technology & SaaS", business_description: "AI media buyer", target_audience: "owner-operators", brand_voice_examples: ["plain"] };

describe("gatherResearch", () => {
  // Dogfood 2026-09-15: with the product's link removed, research read the business homepage and argued from it.
  it("reads only the product's own page, and leaves the product's own details to the product step", async () => {
    const readPage = vi.fn(async () => ({ audit: { status: "ok", findings: [] } }));
    const out = await gatherResearch({
      supabase: {}, userId: "u1", conversation: { metadata: {} }, productId: "p1", productTitle: "Blot",
      intake: normalizeIntake({ dailyBudgetCents: 5000, goal: "more trial signups", objective: "LEADS" }),
      brandKit: { ...BRAND_KIT, website_url: "https://blot.dev" }, businessProfile: { source_url: "https://blot.dev" },
      readers: { ...fakeReaders(), loadProduct: async () => ({ ...BLOT, product_url: null }), readPage },
    });
    expect(readPage).not.toHaveBeenCalled();
    expect(out.sections.page).toMatchObject({ read: false, reason: "no_url" });
    const ids = out.gaps.map((g) => g.id);
    expect(ids).not.toContain("lead_page");
    expect(ids).not.toContain("product_url");
  });

  // Pricing needs none of the page, so a slow page read must not hold it back.
  it("prices the campaign while the page is still being read", async () => {
    const { priceCampaign } = await import("@/lib/ads/business/priceCampaign");
    priceCampaign.mockClear();
    let pricedBeforePageDone = false;
    const readPage = vi.fn(async () => {
      await new Promise((r) => setTimeout(r, 40));
      pricedBeforePageDone = priceCampaign.mock.calls.length > 0;
      return { audit: { status: "ok", url: "https://blot.dev", findings: [] }, reused: true };
    });
    const out = await gatherResearch({
      supabase: {}, userId: "u1", conversation: { metadata: {} }, productId: "p1", productTitle: "Blot",
      intake: normalizeIntake({ dailyBudgetCents: 5000, goal: "more trial signups", objective: "LEADS" }),
      brandKit: BRAND_KIT, readers: fakeReaders({ readPage }),
    });
    expect(pricedBeforePageDone).toBe(true);
    expect(out.sections.economics).toMatchObject({ priced: true });
    expect(out.sections.page).toMatchObject({ read: true });
  });

  it("reads every source, streams a row per source, and asks what a lead is worth", async () => {
    const events = [];
    const out = await gatherResearch({
      supabase: {}, userId: "u1", conversation: { metadata: {} }, productId: "p1", productTitle: "Blot",
      intake: normalizeIntake({ dailyBudgetCents: 5000, goal: "more trial signups", objective: "LEADS" }),
      brandKit: BRAND_KIT, emitSSE: (e) => events.push(e), readers: fakeReaders(),
    });

    expect(out.sections.page).toMatchObject({ read: true, reused: true });
    expect(out.sections.account.pixel).toMatchObject({ state: "read", leads_28d_any_source: 30 });
    expect(out.sections.account.past.count).toBe(1);
    expect(out.sections.economics).toMatchObject({ priced: true, needs_lead_value: true, options: [{ objective: "LEADS", projected_cost_display: "$40" }] });
    expect(out.gaps.map((g) => g.id)).toEqual(["customer_lifetime", "lead_value"]);

    const labels = out.progressRows.map((r) => r.label);
    expect(labels).toContain("Read blot.dev, 1 thing worth fixing");
    expect(labels).toContain("Using Blot Ads Manager");
    expect(out.progressRows.every((r) => r.status === "done")).toBe(true);
    expect(events.at(-1).type).toBe("pipeline_plan");

    const chosen = await gatherResearch({
      supabase: {}, userId: "u1", conversation: { metadata: {} }, productId: "p1", productTitle: "Blot",
      intake: normalizeIntake({ dailyBudgetCents: 5000, goal: "more trial signups", objective: "LEADS", leadDestination: "INSTANT_FORM" }),
      brandKit: BRAND_KIT, readers: fakeReaders(),
    });
    expect(chosen.gaps.map((g) => g.id)).not.toContain("lead_destination");
  });

  /**
   * ⚠️ ONE SPINNER PER PIECE OF WORK. Dogfood 2026-09-29: "Working out what a sale and a lead can
   * cost" spun for the whole of the two benchmark lookups it waits on, so three rows spun for
   * two jobs and it read as stuck. The pricing row opens once the lookups are back.
   */
  it("never spins the pricing row while its own benchmark lookups are still running", async () => {
    const events = [];
    const out = await gatherResearch({
      supabase: {}, userId: "u1", conversation: { metadata: {} }, productId: "p1", productTitle: "Blot",
      intake: normalizeIntake({ dailyBudgetCents: 5000, goal: "more trial signups" }),
      brandKit: BRAND_KIT, emitSSE: (e) => events.push(e), readers: fakeReaders(),
    });
    const pricing = (steps) => steps.find((s) => s.label.startsWith("Working out what") || s.label.startsWith("Priced"));
    const lookingUp = (steps) => steps.some((s) => s.label.startsWith("Looking up benchmark") && s.status === "active");
    for (const e of events.filter((x) => x.type === "pipeline_plan")) {
      const row = pricing(e.steps);
      if (row?.status === "active") expect(lookingUp(e.steps)).toBe(false);
    }
    const lookups = out.progressRows.filter((r) => r.label.includes("benchmark report"));
    expect(lookups).toHaveLength(2);
    // Started together, so the checklist shows them as one batch running in parallel.
    expect(lookups.every((r) => r.group === "benchmarks")).toBe(true);
    expect(out.progressRows.filter((r) => r.group === "reads").length).toBeGreaterThan(1);
    expect(out.progressRows.at(-1).label).toMatch(/^Priced a sale at about .* and a lead at about/);
  });

  it("keeps going when a reader throws, and says what it could not read", async () => {
    const out = await gatherResearch({
      supabase: {}, userId: "u1", conversation: { metadata: {} }, productId: "p1",
      intake: normalizeIntake({ dailyBudgetCents: 5000, objective: "SALES" }),
      brandKit: BRAND_KIT,
      readers: fakeReaders({
        readPage: vi.fn(async () => { throw new Error("timeout"); }),
        loadPastAdSets: vi.fn(async () => { throw new Error("meta down"); }),
      }),
    });
    expect(out.sections.page.read).toBe(false);
    expect(out.blindTo).toEqual(expect.arrayContaining(["landing_page_unreadable", "past_campaigns_unreadable"]));
    expect(out.progressRows.map((r) => r.label)).toEqual(expect.arrayContaining(["Couldn't open blot.dev", "Couldn't read past campaigns"]));
  });

  it("never reads the pixel or history without a chosen account", async () => {
    const readers = fakeReaders({ resolveAccount: vi.fn(async () => ({ integration: null, needsChoice: true, accounts: [{ id: "a", name: "A" }, { id: "b", name: "B" }] })) });
    const out = await gatherResearch({
      supabase: {}, userId: "u1", conversation: { metadata: {} }, productId: "p1",
      intake: normalizeIntake({ budgetDeferred: true, goal: "sales" }), brandKit: BRAND_KIT, readers,
    });
    expect(readers.readPixel).not.toHaveBeenCalled();
    expect(readers.loadPastAdSets).not.toHaveBeenCalled();
    expect(out.gaps.map((g) => g.id)).toContain("ad_account_choice");
  });

  it("prices every campaign type the product could run when the owner named none", async () => {
    const base = { supabase: {}, userId: "u1", conversation: { metadata: {} }, productId: "p1", intake: normalizeIntake({ dailyBudgetCents: 30000, goal: "more customers" }), brandKit: BRAND_KIT };
    const software = await gatherResearch({ ...base, readers: fakeReaders() });
    expect(software.sections.economics.options.map((o) => o.objective)).toEqual(["SALES", "LEADS"]);
    expect(software.gaps.map((g) => g.id)).not.toContain("lead_value");
    expect(software.progressRows.map((r) => r.label)).toContain("Priced a sale at about $40 and a lead at about $40");

    const serviceReaders = () => fakeReaders({ loadProduct: vi.fn(async () => ({ ...BLOT, product_type: "service" })) });
    const service = await gatherResearch({ ...base, readers: serviceReaders() });
    expect(service.sections.economics.options.map((o) => o.objective)).toEqual(["LEADS"]);
    expect(service.gaps.map((g) => g.id)).toContain("lead_value");

    // The owner answers in chat, and the next read closes the gap.
    const answered = await gatherResearch({ ...base, intake: normalizeIntake({ dailyBudgetCents: 30000, goal: "more customers", closeRatePct: 25 }), readers: serviceReaders() });
    expect(answered.gaps.map((g) => g.id)).not.toContain("lead_value");
    expect(answered.sections.economics.options[0].break_even_per_result_cents).toBe(1106);
  });
});
