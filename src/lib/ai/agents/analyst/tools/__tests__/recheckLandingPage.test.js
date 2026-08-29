/**
 * recheck_landing_page — the tool that lets a page fix be finished.
 *
 * ⚠️ THE FAILURE IT EXISTS FOR, VERBATIM. On blot.dev the owner clicked Next on "Fix the page to
 * capture leads", made the change, came back and said "i fixed it - can you review" — and Blot
 * replied "Hit Analyze in the card below", handing the job back to the person who had just done it.
 * The card stayed open because nothing in chat could produce the read that would close it.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const resolvePageAuditMock = vi.fn();
const findRecentAuditMock = vi.fn();

vi.mock("@/services/analysis/onDemand/pageAuditStore", () => ({
  resolvePageAudit: (...a) => resolvePageAuditMock(...a),
  findRecentAudit: (...a) => findRecentAuditMock(...a),
  loadAuditBusiness: async () => ({ name: "Blot" }),
  loadAuditProduct: async () => null,
}));

const resolveCampaignProductMock = vi.fn();
vi.mock("../campaignProduct", () => ({ resolveCampaignProduct: (...a) => resolveCampaignProductMock(...a) }));

const { createRecheckLandingPageTool } = await import("../recheckLandingPage");

const audit = (over = {}) => ({
  status: "ok",
  verdict: "fix_first",
  summary: "Two frictions.",
  findings: [
    { action: "Add a customer quote to the first screen", issue: "No social proof", fix: "…", severity: "important" },
    { action: "Get phone load under 2.5s", issue: "7.3s on a phone", fix: "…", severity: "important" },
  ],
  working: ["Free trial is clear"],
  speed: { paid: { lab: { largest_contentful_paint_ms: 7300 } } },
  ...over,
});

const ctx = () => ({
  supabase: {},
  userId: "u1",
  plan: { plan_data: { objective: "OUTCOME_LEADS", product_focus: { name: "Blot", landing_url: "https://blot.dev" } } },
});

const run = (args, context = ctx()) => createRecheckLandingPageTool(context).execute(args);

beforeEach(() => {
  resolvePageAuditMock.mockReset();
  findRecentAuditMock.mockReset();
  resolveCampaignProductMock.mockReset();
  resolvePageAuditMock.mockResolvedValue({ audit: audit(), row: { id: "new-row" }, reused: false });
  findRecentAuditMock.mockResolvedValue(null);
  resolveCampaignProductMock.mockResolvedValue({ productId: null, productUrl: null });
});

describe("recheck_landing_page — the read", () => {
  /** The whole point: a reused read would hand back the findings the owner just fixed. */
  it("forces a FRESH read and stores it", async () => {
    const out = await run({ url: "https://blot.dev" });
    expect(resolvePageAuditMock.mock.calls[0][0].reuse).toBe(false);
    expect(out.audit_id).toBe("new-row");
  });

  /**
   * ⚠️ THE PRIOR ROW IS READ BEFORE THE NEW ONE IS WRITTEN. findRecentAudit returns the newest
   * matching row, so looking it up afterwards would hand back the read just stored and the
   * before/after would compare the page against itself — reporting "nothing changed" every time.
   */
  it("looks up the previous read before storing the new one", async () => {
    const order = [];
    findRecentAuditMock.mockImplementation(async () => { order.push("find"); return { ...audit(), id: "old-row", created_at: "2026-08-28T20:00:00Z" }; });
    resolvePageAuditMock.mockImplementation(async () => { order.push("store"); return { audit: audit(), row: { id: "new-row" } }; });
    await run({ url: "https://blot.dev" });
    expect(order).toEqual(["find", "store"]);
  });

  it("takes the plan's destination when the model passes no url", async () => {
    await run({});
    expect(resolvePageAuditMock.mock.calls[0][0].url).toBe("https://blot.dev");
  });

  it("accepts a bare domain the owner typed", async () => {
    await run({ url: "blot.dev" });
    expect(resolvePageAuditMock.mock.calls[0][0].url).toBe("https://blot.dev");
  });

  it("asks rather than guessing when there is no page at all", async () => {
    const out = await run({}, { supabase: {}, userId: "u1", plan: null });
    expect(out.ok).toBe(false);
    expect(out.error).toBe("no_url");
    expect(resolvePageAuditMock).not.toHaveBeenCalled();
  });

  /**
   * ⚠️ THE BUG THE FIRST LIVE RECHECK SHIPPED WITH. The turn had no mentioned product and the
   * campaign had no plan, so both of the other sources were null while `campaigns.product_id` sat
   * there populated — and the read was stored under no product at all, beside five earlier rows
   * that all carried it. A read filed without a product runs with no price and no product name,
   * which silently switches off the match check: the one finding a page read cannot make from the
   * page alone.
   */
  it("files the read under the campaign's linked product when nothing else names one", async () => {
    resolveCampaignProductMock.mockResolvedValue({ productId: "prod-1", productUrl: "https://blot.dev" });
    await run({ url: "https://blot.dev" }, { supabase: {}, userId: "u1", plan: null, activeCampaignId: "120249882053350214" });
    expect(resolvePageAuditMock.mock.calls[0][0].productId).toBe("prod-1");
    // And the comparison has to look under the same product, or it finds no earlier read.
    expect(findRecentAuditMock.mock.calls[0][0].productId).toBe("prod-1");
  });

  it("prefers a product the owner actually named this turn", async () => {
    resolveCampaignProductMock.mockResolvedValue({ productId: "prod-1", productUrl: null });
    await run({ url: "https://blot.dev" }, { ...ctx(), activeProductId: "prod-mentioned" });
    expect(resolvePageAuditMock.mock.calls[0][0].productId).toBe("prod-mentioned");
  });

  it("falls back to the linked product's own page when there is no plan and no url", async () => {
    resolveCampaignProductMock.mockResolvedValue({ productId: "prod-1", productUrl: "https://shop.com/serum" });
    await run({}, { supabase: {}, userId: "u1", plan: null, activeCampaignId: "c1" });
    expect(resolvePageAuditMock.mock.calls[0][0].url).toBe("https://shop.com/serum");
  });

  it("meters the vision call", async () => {
    await run({ url: "https://blot.dev" });
    expect(resolvePageAuditMock.mock.calls[0][0].meter).toMatchObject({ userId: "u1", action: "analysis" });
  });
});

describe("recheck_landing_page — what comes back", () => {
  it("returns both reads so the model can compare them itself", async () => {
    findRecentAuditMock.mockResolvedValue({ ...audit(), id: "old-row", created_at: "2026-08-28T20:00:00Z" });
    resolvePageAuditMock.mockResolvedValue({
      audit: audit({
        verdict: "ready",
        findings: [{ action: "Get phone load under 2.5s", issue: "7.1s on a phone", fix: "…", severity: "important" }],
        speed: { paid: { lab: { largest_contentful_paint_ms: 7100 } } },
      }),
      row: { id: "new-row" },
    });

    const out = await run({ url: "https://blot.dev", changed: "added a customer quote" });
    expect(out.previous.finding_count).toBe(2);
    expect(out.current.finding_count).toBe(1);
    expect(out.previous.findings[0].action).toMatch(/customer quote/);
    expect(out.previous_read_at).toBe("2026-08-28T20:00:00Z");
  });

  /**
   * ⚠️ ONLY WHAT CAN BE COUNTED WITHOUT READING. A string-match diff over free-text findings would
   * let "resolved" be claimed for a finding that was merely reworded — and the owner would be told
   * their page is fixed on the strength of a fuzzy match, in a report that reads as measured fact.
   */
  it("counts the movement it can count, and never claims a finding is fixed", async () => {
    findRecentAuditMock.mockResolvedValue({ ...audit(), id: "old-row" });
    resolvePageAuditMock.mockResolvedValue({
      audit: audit({ verdict: "ready", findings: [], speed: { paid: { lab: { largest_contentful_paint_ms: 2100 } } } }),
      row: { id: "new-row" },
    });

    const out = await run({ url: "https://blot.dev" });
    expect(out.movement).toEqual({
      verdict: "fix_first → ready",
      finding_count: "2 → 0",
      critical_count: "0 → 0",
      load_seconds_on_phone: "7.3s → 2.1s",
    });
    expect(JSON.stringify(out)).not.toMatch(/resolved_findings|fixed_findings/);
    expect(out.note).toMatch(/Compare the two findings lists yourself/);
  });

  // Without one there is no before, and calling it a before/after would invent a baseline.
  it("says so plainly when there is no earlier read", async () => {
    const out = await run({ url: "https://blot.dev" });
    expect(out.previous).toBeNull();
    expect(out.movement).toBeNull();
    expect(out.note).toMatch(/no earlier read/i);
  });

  /** A page that is now dead IS the answer to "did my change work". Never a thrown turn. */
  it("returns a dead page as a result, not a failure", async () => {
    resolvePageAuditMock.mockResolvedValue({ audit: { status: "dead", error: "404" }, row: { id: "dead-row" } });
    const out = await run({ url: "https://blot.dev" });
    expect(out.ok).toBe(true);
    expect(out.status).toBe("dead");
    expect(out.audit_id).toBe("dead-row");
  });

  it("degrades a thrown read to an error the model can speak to", async () => {
    resolvePageAuditMock.mockRejectedValue(new Error("firecrawl down"));
    const out = await run({ url: "https://blot.dev" });
    expect(out.ok).toBe(false);
    expect(out.error).toBe("read_failed");
  });
});
