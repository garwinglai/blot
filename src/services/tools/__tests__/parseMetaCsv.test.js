import { describe, it, expect, vi } from "vitest";

// The model pass is only for headers the alias table did not recognize. Stubbed
// to return nothing, so every assertion below is about the DETERMINISTIC path —
// which is the one that has to be right for the exports people actually have.
vi.mock("@/lib/ai/core/router", () => ({
  generateObjectWithFallback: vi.fn(async () => ({ object: { columns: [] } })),
}));

const { parseMetaCsv, parseCsvRows, mapHeaders } = await import("../parseMetaCsv");

describe("parseCsvRows", () => {
  /**
   * ⚠️ THE REASON THIS IS NOT text.split(","). Campaign names routinely contain
   * commas ("Prospecting | US, CA, UK"), and a naive split shifts every column
   * after it by one — so spend lands in the impressions column and the analysis
   * is confidently about numbers that were never there.
   */
  it("keeps a quoted comma inside its own field", () => {
    const rows = parseCsvRows('Campaign name,Amount spent\n"Prospecting | US, CA, UK",1240.50\n');
    expect(rows[1]).toEqual(["Prospecting | US, CA, UK", "1240.50"]);
  });

  it("understands an escaped quote", () => {
    const rows = parseCsvRows('name\n"The ""Big"" Sale"\n');
    expect(rows[1]).toEqual(['The "Big" Sale']);
  });

  it("handles Windows line endings, which is what an export usually has", () => {
    const rows = parseCsvRows("a,b\r\n1,2\r\n");
    expect(rows).toEqual([["a", "b"], ["1", "2"]]);
  });

  it("drops blank lines rather than treating them as rows", () => {
    expect(parseCsvRows("a,b\n1,2\n\n\n")).toHaveLength(2);
  });
});

describe("mapHeaders", () => {
  /**
   * ⚠️ LINK CLICKS MUST BEAT ALL CLICKS. All-clicks counts likes, shares and
   * profile taps; used as link clicks it inflates the click-through rate and
   * hides a landing page problem behind a healthy-looking CTR.
   */
  it("prefers link clicks over all clicks when both are present", () => {
    const { mapping } = mapHeaders(["Clicks (all)", "Link clicks", "Amount spent (USD)"]);
    expect(mapping.link_clicks).toBe(1);
  });

  it("still finds clicks when link clicks are absent", () => {
    const { mapping } = mapHeaders(["Clicks (all)", "Impressions"]);
    expect(mapping.link_clicks).toBe(0);
  });

  it("ignores ids, names and dates instead of offering them to the model", () => {
    const { unmatched } = mapHeaders(["Campaign name", "Campaign ID", "Reporting starts", "Day"]);
    expect(unmatched).toEqual([]);
  });

  it("ignores costs and ratios, which are recomputed from the raw counts", () => {
    // An exported CPA may be rounded or scoped to a different attribution window.
    const { mapping, unmatched } = mapHeaders(["Cost per purchase", "CTR (all)", "CPC (all)"]);
    expect(mapping).toEqual({});
    expect(unmatched).toEqual([]);
  });

  it("hands genuinely unknown headers on for the model to look at", () => {
    const { unmatched } = mapHeaders(["Gastos totales", "Compras en el sitio web"]);
    expect(unmatched.map((u) => u.header)).toEqual(["Gastos totales", "Compras en el sitio web"]);
  });

  /**
   * ⚠️ ROAS IS A MULTIPLE, NOT AN AMOUNT. Read as revenue it turns $4,200 of
   * sales into $2 and reports a wildly profitable campaign as a catastrophe.
   */
  it("never mistakes ROAS for revenue", () => {
    const { mapping } = mapHeaders([
      "Amount spent (USD)",
      "Website purchase ROAS (return on ad spend)",
    ]);
    expect(mapping.revenue).toBeUndefined();
  });

  /**
   * ⚠️ THE COST COLUMN IS NAMED AFTER WHATEVER EVENT THE ACCOUNT DEFINED, so
   * there is no finite list of them and a prefix rule is the only thing that
   * scales. Left unignored they would all be offered to the model as candidate
   * result columns.
   */
  it("ignores cost-per-anything, however the event was named", () => {
    const { mapping, unmatched } = mapHeaders([
      "Cost per Add to Cart",
      "Cost per Complete Registration",
      "Cost per Schedule",
    ]);
    expect(mapping).toEqual({});
    expect(unmatched).toEqual([]);
  });

  it("does not let one column be claimed by two fields", () => {
    const { mapping } = mapHeaders(["Amount spent (USD)", "Impressions", "Website purchases"]);
    const indexes = Object.values(mapping);
    expect(new Set(indexes).size).toBe(indexes.length);
  });
});

describe("parseMetaCsv", () => {
  const summary = [
    "Campaign name,Amount spent (USD),Impressions,Link clicks,Website purchases,Website purchases conversion value,Frequency",
    '"Prospecting | US, CA",2100.00,300000,3000,70,4200.00,2.10',
    "",
  ].join("\n");

  it("reads a one-row summary export", async () => {
    const out = await parseMetaCsv(summary);
    expect(out.ok).toBe(true);
    expect(out.metrics).toMatchObject({
      spend: 2100,
      impressions: 300000,
      link_clicks: 3000,
      purchases: 70,
      revenue: 4200,
      frequency: 2.1,
    });
    expect(out.rows).toBe(1);
  });

  /**
   * ⚠️ SUMS ARE SUMS AND RATIOS ARE NOT. Adding a fortnight of daily frequency
   * rows gives 30-something and reads as catastrophic ad fatigue on a campaign
   * nobody has seen twice.
   */
  it("adds up counts across days but averages frequency", async () => {
    const daily = [
      "Day,Amount spent (USD),Impressions,Link clicks,Website purchases,Frequency",
      "2026-08-01,100.00,10000,100,3,1.50",
      "2026-08-02,100.00,10000,100,4,2.50",
      "",
    ].join("\n");

    const out = await parseMetaCsv(daily);
    expect(out.metrics.spend).toBe(200);
    expect(out.metrics.impressions).toBe(20000);
    expect(out.metrics.purchases).toBe(7);
    // Equal impressions both days, so the weighted mean is the plain mean.
    expect(out.metrics.frequency).toBe(2);
  });

  it("weights the frequency average by each row's own impressions", async () => {
    const daily = [
      "Day,Amount spent (USD),Impressions,Frequency",
      "2026-08-01,10.00,1000,1.00",
      "2026-08-02,90.00,9000,3.00",
      "",
    ].join("\n");

    const out = await parseMetaCsv(daily);
    // (1x1000 + 3x9000) / 10000 = 2.8, not the unweighted 2.0.
    expect(out.metrics.frequency).toBe(2.8);
  });

  it("reads thousands separators and currency symbols people paste", async () => {
    const out = await parseMetaCsv(
      'Amount spent (USD),Impressions\n"$12,400.50","1,203,000"\n',
    );
    expect(out.metrics.spend).toBe(12400.5);
    expect(out.metrics.impressions).toBe(1203000);
  });

  it("treats a dash as no value rather than as zero", async () => {
    // Meta writes "-" in a column that had no events, and Number("-") is NaN.
    const out = await parseMetaCsv(
      "Amount spent (USD),Impressions,Website purchases\n100.00,10000,-\n",
    );
    expect(out.ok).toBe(true);
    expect(out.metrics.purchases).toBeUndefined();
  });

  it("refuses an export with no spend or impressions rather than guessing", async () => {
    const out = await parseMetaCsv("Campaign name,Reach\nAcme,1000\n");
    expect(out.ok).toBe(false);
    expect(out.reason).toContain("spend and impressions");
  });

  it("refuses an empty file", async () => {
    expect((await parseMetaCsv("")).ok).toBe(false);
    expect((await parseMetaCsv("   ")).ok).toBe(false);
  });

  it("refuses a header row with nothing under it", async () => {
    const out = await parseMetaCsv("Amount spent (USD),Impressions\n");
    expect(out.ok).toBe(false);
  });

  it("reports the columns it could not place, so the form can say so", async () => {
    const out = await parseMetaCsv(
      "Amount spent (USD),Impressions,Estimated ad recall lift (people)\n100,10000,50\n",
    );
    expect(out.ok).toBe(true);
    expect(out.unmatched).toContain("Estimated ad recall lift (people)");
  });
});
