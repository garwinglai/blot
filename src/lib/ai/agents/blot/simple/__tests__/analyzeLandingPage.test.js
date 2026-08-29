/**
 * analyze_landing_page — the tool that makes "I changed the page, read it again" real.
 *
 * The campaign build reuses a page read for a week and says so out loud. Before this tool the
 * owner's answer to that had nowhere to go: Blot could open the page and describe it, but the
 * analysis behind the pill stayed the old one, so the thing that PERSISTS was the stale thing.
 *
 * What is pinned here is the part whose failure would be silent: that "read it again" really does
 * re-read, that a read nobody could store never claims a report the owner can open, and that the
 * price it checks the page against comes from the record rather than the model.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const resolveMock = vi.fn();
const productMock = vi.fn();
const businessMock = vi.fn();

vi.mock("@/services/analysis/onDemand/pageAuditStore", async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    resolvePageAudit: (...a) => resolveMock(...a),
    loadAuditProduct: (...a) => productMock(...a),
    loadAuditBusiness: (...a) => businessMock(...a),
  };
});
vi.mock("@/lib/billing/credits", () => ({ meterForLLM: () => ({ userId: "u1" }) }));

const { createAnalyzeLandingPageTool } = await import("../analyzeLandingPage");

const ROW = { id: "aud-1", created_at: "2026-08-20T10:00:00Z" };
const OK = {
  audit: {
    status: "ok",
    url: "https://shop.com/serum",
    verdict: "fix_first",
    page_type: "a product checkout",
    summary: "Strong page, two things to fix.",
    working: ["The reviews are specific and dated"],
    findings: [
      { severity: "critical", issue: "The price contradicts your record", fix: "Set it to $48", effort: "quick" },
      { severity: "minor", issue: "The returns line is buried", fix: "Move it under the button", effort: "quick" },
    ],
  },
  row: ROW,
  reused: false,
};

const ctx = (over = {}) => ({ supabase: {}, userId: "u1", ...over });
const run = (args, over = {}) => createAnalyzeLandingPageTool(ctx(over)).execute(args);

beforeEach(() => {
  resolveMock.mockReset();
  productMock.mockReset();
  businessMock.mockReset();
  productMock.mockResolvedValue(null);
  businessMock.mockResolvedValue(null);
  resolveMock.mockResolvedValue(OK);
});

describe("the report the owner can open", () => {
  it("hands back the row id the pill opens, plus the read itself", async () => {
    const r = await run({ url: "shop.com/serum" });
    expect(r.ok).toBe(true);
    expect(r.page_audit_id).toBe("aud-1");
    expect(r.url).toBe("https://shop.com/serum");
    expect(r.verdict).toBe("fix_first");
    expect(r.finding_count).toBe(2);
    expect(r.note).toMatch(/View Page Analysis/);
  });

  /**
   * ⚠️ A PILL THAT OPENS NOTHING IS WORSE THAN NO PILL. The read can succeed and the insert fail;
   * the findings still reach the reply, but nothing may promise a button the owner does not have.
   */
  it("never names the button when the read could not be stored", async () => {
    resolveMock.mockResolvedValue({ ...OK, row: null });
    const r = await run({ url: "shop.com/serum" });
    expect(r.page_audit_id).toBeNull();
    expect(r.note).not.toMatch(/View Page Analysis/);
    expect(r.finding_count).toBe(2);
  });
});

describe("reuse, and the question that follows it", () => {
  it("passes the owner's re-read straight through as a fresh look", async () => {
    await run({ url: "shop.com/serum", reanalyze: true });
    expect(resolveMock.mock.calls[0][0].reuse).toBe(false);
  });

  it("reuses by default, so asking about the page costs nothing", async () => {
    await run({ url: "shop.com/serum" });
    expect(resolveMock.mock.calls[0][0].reuse).toBe(true);
  });

  // The owner is the only one who knows whether they edited it. A reused read that reads as fresh
  // is the failure that would make them stop believing the analysis.
  it("says out loud when nothing was re-read", async () => {
    resolveMock.mockResolvedValue({ ...OK, reused: true });
    const r = await run({ url: "shop.com/serum" });
    expect(r.reused).toBe(true);
    expect(r.note).toMatch(/did NOT read the page again/i);
  });
});

describe("which page, and what it is checked against", () => {
  it("falls back to the page this campaign points at", async () => {
    await run({}, { plan: { plan_data: { product_focus: { landing_url: "https://shop.com/serum" } } } });
    expect(resolveMock.mock.calls[0][0].url).toBe("https://shop.com/serum");
  });

  it("asks rather than guessing when there is no page anywhere", async () => {
    const r = await run({});
    expect(r.ok).toBe(false);
    expect(resolveMock).not.toHaveBeenCalled();
  });

  it("refuses a destination that isn't a web address", async () => {
    const r = await run({ url: "myapp://deeplink" });
    expect(r.ok).toBe(false);
    expect(resolveMock).not.toHaveBeenCalled();
  });

  // The whole value of the match check is catching "your record says $48, the page says $37" — a
  // price the model typed from memory would simply agree with whichever it saw last.
  it("reads the product from the record, never from the model", async () => {
    productMock.mockResolvedValue({ id: "prod-1", selling: "Glow Serum", price: "$48.00" });
    await run({ url: "shop.com/serum", product_id: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee" });
    const args = resolveMock.mock.calls[0][0];
    expect(args.product.price).toBe("$48.00");
    expect(args.productId).toBe("prod-1");
  });

  it("falls back to the product already in focus this conversation", async () => {
    await run({ url: "shop.com/serum" }, { mentionScope: { activeProductId: "prod-9" } });
    expect(productMock).toHaveBeenCalledWith(expect.anything(), "u1", "prod-9");
  });
});

describe("it never takes the turn down", () => {
  it("says so plainly when there is nowhere to store a report", async () => {
    const r = await createAnalyzeLandingPageTool({}).execute({ url: "shop.com" });
    expect(r.ok).toBe(false);
    expect(r.reason).toMatch(/inspect_website/);
    expect(resolveMock).not.toHaveBeenCalled();
  });

  it("returns a reason instead of throwing when the read fails", async () => {
    resolveMock.mockRejectedValue(new Error("firecrawl is down"));
    const r = await run({ url: "shop.com/serum" });
    expect(r.ok).toBe(false);
    expect(r.reason).toMatch(/couldn't finish/i);
  });

  it("reports a dead page as a failure rather than a clean read", async () => {
    resolveMock.mockResolvedValue({ audit: { status: "dead", error: "That address returns 404." }, row: ROW, reused: false });
    const r = await run({ url: "shop.com/serum" });
    expect(r.ok).toBe(false);
    expect(r.reason).toMatch(/404/);
  });
});
