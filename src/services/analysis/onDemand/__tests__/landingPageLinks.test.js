/**
 * Getting the owner back to the read.
 *
 * ⚠️ EVERY TEST HERE IS ABOUT ONE ID SURVIVING. A verdict in the report and a page fix on a card are
 * both claims the owner cannot check without opening the analysis behind them, and `audit_id` /
 * `page_audit_id` is the only route back to it. When it goes missing nothing errors — a button
 * renders that opens nothing, or does not render at all, which is exactly the kind of failure that
 * ships.
 */
import { describe, it, expect } from "vitest";
import { toReportLandingPages, stampPageAudits, pageAuditPatches } from "../landingPageLinks";

const read = (over = {}) => ({
  readable: true,
  url: "https://shop.com/serum",
  weak_stage: "add_to_carts",
  reused: false,
  audit: {
    verdict: "fix_first",
    page_type: "a single-product page",
    summary: "Reads well, two frictions.",
    findings: [
      { severity: "critical", effort: "quick", action: "Show the price", issue: "No price", fix: "Put $48 beside the button" },
      { severity: "important", effort: "moderate", action: "Move the CTA up", issue: "Buried CTA", fix: "Move it up" },
      { severity: "critical", effort: "project", action: "Match the ad", issue: "Broken promise", fix: "Match the ad" },
    ],
    working: ["Fast on a phone", "Clear hero"],
  },
  row: { id: "aaaa1111-0000-4000-8000-000000000001", created_at: "2026-08-27T10:00:00Z" },
  ...over,
});

describe("toReportLandingPages", () => {
  it("carries what the report needs to state the read itself, not just point at it", () => {
    const [page] = toReportLandingPages([read()]);
    expect(page).toEqual({
      url: "https://shop.com/serum",
      audit_id: "aaaa1111-0000-4000-8000-000000000001",
      verdict: "fix_first",
      page_type: "a single-product page",
      summary: "Reads well, two frictions.",
      finding_count: 3,
      critical_count: 2,
      findings: [
        { action: "Show the price", issue: "No price", severity: "critical", effort: "quick" },
        { action: "Move the CTA up", issue: "Buried CTA", severity: "important", effort: "moderate" },
        { action: "Match the ad", issue: "Broken promise", severity: "critical", effort: "project" },
      ],
      working_count: 2,
      weak_stage: "add_to_carts",
      analyzed_at: "2026-08-27T10:00:00Z",
      reused: false,
    });
  });

  /**
   * ⚠️ THE STEP-BY-STEP `fix` STAYS IN THE PANEL. It is a paragraph per finding, written to be read
   * beside a screenshot of the spot it is about — six of them would bury the report column, and the
   * whole point of the button is that there is something behind it.
   */
  it("leaves the how-to-fix paragraph behind the button", () => {
    const [page] = toReportLandingPages([read()]);
    expect(page.findings.every((f) => f.fix === undefined)).toBe(true);
  });

  it("falls back to the issue when a finding has no scannable action", () => {
    const [page] = toReportLandingPages([read({
      audit: { verdict: "fix_first", findings: [{ severity: "minor", issue: "Reviews are below the fold" }], working: [] },
    })]);
    expect(page.findings[0].action).toBe("Reviews are below the fold");
    // An unlabelled finding still gets a severity and an effort, so the report never renders a
    // finding with a blank tag beside it.
    expect(page.findings[0]).toMatchObject({ severity: "minor", effort: "moderate" });
  });

  /**
   * ⚠️ THE COUNT IS THE FULL COUNT, THE LIST IS CAPPED. The report shows six and says how many more
   * there are; carrying only six and counting six would present a partial list as the whole one.
   */
  it("caps the spelled-out findings at 6 but counts them all", () => {
    const many = Array.from({ length: 9 }, (_, i) => ({ severity: "important", action: `Fix ${i}`, issue: `Issue ${i}` }));
    const [page] = toReportLandingPages([read({ audit: { verdict: "fix_first", findings: many, working: [] } })]);
    expect(page.finding_count).toBe(9);
    expect(page.findings).toHaveLength(6);
    expect(page.findings[0].action).toBe("Fix 0"); // worst money first, so the cap drops the least important
  });

  // A marker is the analyzer saying "go and look at this yourself" — there is no read to open.
  it("drops a page that could not be read", () => {
    expect(toReportLandingPages([{ readable: false, url: "https://shop.com/x", skipped_reason: "read_error" }])).toEqual([]);
  });

  /** No row means the read happened but the store did not keep it. A button for it opens nothing. */
  it("drops a read that was never stored", () => {
    expect(toReportLandingPages([read({ row: null })])).toEqual([]);
  });

  it("keeps the reuse flag, so the report can state how old the read is", () => {
    expect(toReportLandingPages([read({ reused: true })])[0].reused).toBe(true);
  });

  it("carries a clean page as zero findings rather than as a missing key", () => {
    const [page] = toReportLandingPages([read({ audit: { verdict: "ready", summary: "Nothing to fix.", findings: [], working: ["Fast"] } })]);
    expect(page.findings).toEqual([]);
    expect(page.finding_count).toBe(0);
    expect(page.working_count).toBe(1);
  });

  it("is empty for no pages", () => {
    expect(toReportLandingPages()).toEqual([]);
    expect(toReportLandingPages([])).toEqual([]);
  });
});

describe("stampPageAudits", () => {
  it("links an advisory to the read of the page it names", () => {
    const [a] = stampPageAudits([{ title: "Show the price", page_url: "https://shop.com/serum" }], [read()]);
    expect(a.page_audit_id).toBe("aaaa1111-0000-4000-8000-000000000001");
  });

  /**
   * ⚠️ THE MODEL WRITES THE URL BACK IN ITS OWN HAND. It routinely echoes the address without the
   * tracking Meta appended, or with a trailing slash it did not have — matching on the raw string
   * would silently drop the link for the common case.
   */
  it("matches through tracking params and a trailing slash", () => {
    const [a] = stampPageAudits(
      [{ page_url: "https://shop.com/serum/?utm_source=fb&fbclid=123" }],
      [read({ url: "https://shop.com/serum" })],
    );
    expect(a.page_audit_id).toBe("aaaa1111-0000-4000-8000-000000000001");
  });

  it("leaves an advisory about a different page alone", () => {
    const [a] = stampPageAudits([{ page_url: "https://shop.com/other" }], [read()]);
    expect(a.page_audit_id).toBeUndefined();
  });

  it("leaves an advisory that is not about a page alone", () => {
    const [a] = stampPageAudits([{ title: "Confirm your margin" }], [read()]);
    expect(a).toEqual({ title: "Confirm your margin" });
  });

  it("does not stamp from a read that was never stored", () => {
    const [a] = stampPageAudits([{ page_url: "https://shop.com/serum" }], [read({ row: null })]);
    expect(a.page_audit_id).toBeUndefined();
  });

  it("picks the right read when several pages were opened", () => {
    const pages = [read(), read({ url: "https://shop.com/quiz", row: { id: "bbbb2222-0000-4000-8000-000000000002" } })];
    const stamped = stampPageAudits(
      [{ page_url: "https://shop.com/quiz" }, { page_url: "https://shop.com/serum" }],
      pages,
    );
    expect(stamped.map((a) => a.page_audit_id)).toEqual([
      "bbbb2222-0000-4000-8000-000000000002",
      "aaaa1111-0000-4000-8000-000000000001",
    ]);
  });

  it("survives no advisories and no pages", () => {
    expect(stampPageAudits()).toEqual([]);
    expect(stampPageAudits([{ page_url: "https://shop.com/serum" }], [])).toEqual([{ page_url: "https://shop.com/serum" }]);
  });
});

/**
 * ⚠️ THE CARDS THAT NEED THE LINK MOST ARE THE ONES stampPageAudits CANNOT REACH. A page fix stays
 * on the board until the owner does it, and a re-emitted advisory is re-ranked in place rather than
 * re-inserted — so the longest-standing page cards were the only ones that could never acquire an
 * id. Found on garwing@blot.dev: two open page cards, top of the board, both stranded at null.
 */
describe("pageAuditPatches", () => {
  const row = (over = {}) => ({ id: "row-1", signal_data: { source: "on_demand_report", page_url: "https://shop.com/serum" }, ...over });

  it("gives an open page card this run's read of its page", () => {
    const [patch] = pageAuditPatches([row()], [read()]);
    expect(patch.id).toBe("row-1");
    expect(patch.signal_data.page_audit_id).toBe("aaaa1111-0000-4000-8000-000000000001");
    // Everything else on the card survives — this is a gap fill, not a rewrite.
    expect(patch.signal_data.source).toBe("on_demand_report");
    expect(patch.signal_data.page_url).toBe("https://shop.com/serum");
  });

  /** An older card stays pointed at the read it was written from, not repointed at today's. */
  it("never overwrites a card that already has one", () => {
    const already = row({ signal_data: { page_url: "https://shop.com/serum", page_audit_id: "an-older-read" } });
    expect(pageAuditPatches([already], [read()])).toEqual([]);
  });

  it("skips cards that are not about a page, and pages with no read this run", () => {
    expect(pageAuditPatches([row({ signal_data: { fact_key: "close_rate" } })], [read()])).toEqual([]);
    expect(pageAuditPatches([row({ signal_data: { page_url: "https://shop.com/other" } })], [read()])).toEqual([]);
    expect(pageAuditPatches([row()], [])).toEqual([]);
  });

  // Meta's tracking is on the card's URL and not on the read's, which is the normal case.
  it("matches through tracking params", () => {
    const tracked = row({ signal_data: { page_url: "https://shop.com/serum?utm_source=meta&utm_campaign=x" } });
    expect(pageAuditPatches([tracked], [read()])[0].signal_data.page_audit_id).toBe("aaaa1111-0000-4000-8000-000000000001");
  });

  it("survives an empty board", () => {
    expect(pageAuditPatches()).toEqual([]);
    expect(pageAuditPatches([], [read()])).toEqual([]);
  });
});
