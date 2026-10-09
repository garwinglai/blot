/**
 * The analyzer's landing-page walk: which destinations a leaking campaign opens, in what order,
 * and what it hands the shared read.
 *
 * ⚠️ WHAT IS BEING TESTED HERE IS THE WALK, NOT THE READ. Judging the page belongs to
 * `auditLandingPage` (its own tests), reached through `resolvePageAudit` so the read is stored and
 * reusable. These cover the half only the analyzer can do: rank the leakers by money lost, avoid
 * paying twice for one URL, hand the read the leaking ad, and never let a page it cannot open cost
 * the analysis.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const resolvePageAuditMock = vi.fn();
const loadAuditBusinessMock = vi.fn();
const getCreativeMock = vi.fn();
const fixTimes = new Map();

vi.mock("../pageAuditStore", () => ({
  resolvePageAudit: (...a) => resolvePageAuditMock(...a),
  loadAuditBusiness: (...a) => loadAuditBusinessMock(...a),
  pageKey: (u) => String(u).replace(/^https?:\/\/(www\.)?/, ""),
}));
vi.mock("../pageFixTimes", () => ({ loadPageFixTimes: async () => fixTimes }));
vi.mock("@/services/meta/ads", () => ({ getCreative: (...a) => getCreativeMock(...a) }));

const { resolveLandingPageAudits } = await import("../landingPageAudits");
const { PAGE_SITUATIONS } = await import("../pageAnalysisBrief");

const leaker = (over) => ({
  ref: "ad:0",
  name: "Ad",
  spend: 100,
  funnel_graded: { weak_stage: "add_to_carts", weak_shortfall: 0.5 },
  ...over,
});

const ok = (over = {}) => ({
  audit: { status: "ok", verdict: "fix_first", findings: [{ severity: "critical", issue: "x", fix: "y" }], working: [] },
  row: { id: "audit-1" },
  reused: false,
  ...over,
});

const ctx = () => ({ supabase: {}, userId: "u1", product: { name: "Serum" }, objective: "OUTCOME_SALES" });

beforeEach(() => {
  fixTimes.clear();
  resolvePageAuditMock.mockReset();
  loadAuditBusinessMock.mockReset();
  getCreativeMock.mockReset();
  resolvePageAuditMock.mockResolvedValue(ok());
  loadAuditBusinessMock.mockResolvedValue({ business_name: "Shop" });
});

describe("resolveLandingPageAudits — which destinations get read", () => {
  it("reads each DISTINCT destination once, worst bleeder first", async () => {
    const pages = await resolveLandingPageAudits("tok", {
      ads: [
        leaker({ ref: "ad:0", spend: 900, linkUrl: "https://shop.com/serum" }),
        leaker({ ref: "ad:1", spend: 800, linkUrl: "https://shop.com/serum/?utm_source=fb" }), // same page
        leaker({ ref: "ad:2", spend: 700, linkUrl: "https://shop.com/quiz" }),
      ],
    }, ctx());
    expect(pages.map((p) => p.url)).toEqual(["https://shop.com/serum", "https://shop.com/quiz"]);
    expect(resolvePageAuditMock).toHaveBeenCalledTimes(2);
  });

  it("caps at 3 distinct destinations", async () => {
    const pages = await resolveLandingPageAudits("tok", {
      ads: [1, 2, 3, 4, 5].map((n) => leaker({ ref: `ad:${n}`, spend: 1000 - n, linkUrl: `https://shop.com/p${n}` })),
    }, ctx());
    expect(pages).toHaveLength(3);
    expect(resolvePageAuditMock).toHaveBeenCalledTimes(3);
  });

  it("resolves a missing linkUrl via getCreative", async () => {
    getCreativeMock.mockResolvedValue({ linkUrl: "https://shop.com/fetched" });
    const pages = await resolveLandingPageAudits("tok", { ads: [leaker({ linkUrl: null, creativeId: "c1" })] }, ctx());
    expect(pages[0].url).toBe("https://shop.com/fetched");
  });

  it("opens nothing when the campaign has no ads to point at a page", async () => {
    expect(await resolveLandingPageAudits("tok", { ads: [] }, ctx())).toEqual([]);
    expect(resolvePageAuditMock).not.toHaveBeenCalled();
  });

  /**
   * ⚠️ THE READ USED TO WAIT FOR A LEAK, SO IT ONLY EVER ARRIVED LATE. By the time a stage grades
   * badly enough to trigger it, the owner has already paid for the diagnosis in wasted spend. With
   * nothing leaking the page is read anyway and flagged `proactive`, so the prompt frames it as a
   * check rather than as the explanation for a leak that does not exist.
   */
  it("reads the top-spend destination anyway when no ad leaks at a landing stage", async () => {
    const pages = await resolveLandingPageAudits("tok", {
      ads: [
        leaker({ name: "Small", spend: 10, linkUrl: "https://shop.com/small", funnel_graded: { weak_stage: "clicks" } }),
        leaker({ name: "Big", spend: 900, linkUrl: "https://shop.com/big", funnel_graded: { weak_stage: "clicks" } }),
      ],
    }, ctx());
    expect(pages).toHaveLength(1);
    expect(pages[0].url).toBe("https://shop.com/big");
    expect(pages[0].proactive).toBe(true);
    // ⚠️ NO LEAKING STAGE ON A ROUTINE READ. That ad's weakest step is "clicks", which is an ad
    // problem, not a page one — passing it through would have the read diagnose a leak on the
    // wrong side of the click.
    expect(pages[0].weak_stage).toBeNull();
    expect(resolvePageAuditMock.mock.calls[0][0].leakNote).toBeNull();
  });

  it("prefers the leaking ad over the biggest spender", async () => {
    const pages = await resolveLandingPageAudits("tok", {
      ads: [
        leaker({ name: "Big", spend: 900, linkUrl: "https://shop.com/big", funnel_graded: { weak_stage: "clicks" } }),
        leaker({ name: "Leaky", spend: 10, linkUrl: "https://shop.com/leaky", funnel_graded: { weak_stage: "purchases", weak_shortfall: 0.9 } }),
      ],
    }, ctx());
    expect(pages[0].url).toBe("https://shop.com/leaky");
    expect(pages[0].proactive).toBe(false);
  });
});

describe("resolveLandingPageAudits — what the shared read is told", () => {
  it("names the situation as DIAGNOSING and passes the leaking stage in plain words", async () => {
    await resolveLandingPageAudits("tok", { ads: [leaker({ linkUrl: "https://shop.com/serum" })] }, ctx());
    const arg = resolvePageAuditMock.mock.calls[0][0];
    expect(arg.situation).toBe(PAGE_SITUATIONS.DIAGNOSING);
    expect(arg.leakNote).toMatch(/add to carts/);
    expect(arg.url).toBe("https://shop.com/serum");
    expect(arg.objective).toBe("OUTCOME_SALES");
  });

  /**
   * ⚠️ THE AD'S COPY AND ITS PICTURE TRAVEL TOGETHER OR NOT AT ALL. Copy alone lets the read claim
   * it checked a visual continuity it never saw; a picture with no copy gives it a promise it
   * cannot quote. This is the whole reason the analysis call can stop looking at the page itself —
   * the ad-to-page match moves INTO the read rather than being lost.
   */
  it("hands the read the leaking ad's own copy and picture", async () => {
    await resolveLandingPageAudits("tok", {
      ads: [leaker({ ref: "ad:0", name: "Studio Hero", linkUrl: "https://shop.com/serum", headline: "Brighter in 14 days", body: "Glow Serum" })],
    }, { ...ctx(), creativeImages: [{ ref: "ad:0", image: "IMG" }] });

    const arg = resolvePageAuditMock.mock.calls[0][0];
    expect(arg.product.ad_promise).toBe("Brighter in 14 days — Glow Serum");
    expect(arg.adCreative.image).toBe("IMG");
    expect(arg.adCreative.label).toContain("Studio Hero");
    expect(arg.adCreative.label).toContain("Brighter in 14 days");
  });

  it("degrades to the product record when the ad has copy but no picture", async () => {
    await resolveLandingPageAudits("tok", {
      ads: [leaker({ linkUrl: "https://shop.com/serum", headline: "Brighter in 14 days" })],
    }, ctx()); // no creativeImages — attachCreativeContext only resolves the top-spend ads

    const arg = resolvePageAuditMock.mock.calls[0][0];
    expect(arg.adCreative).toBeNull();
    // The copy still rides along — it is the promise the read checks the page against; what is
    // lost is only the visual half of the match.
    expect(arg.product.ad_promise).toBe("Brighter in 14 days");
    expect(arg.product.name).toBe("Serum");
  });

  it("marks whether the page was actually checked against the ad", async () => {
    const facts = { ads: [leaker({ ref: "ad:0", linkUrl: "https://shop.com/serum", headline: "H", body: "B" })] };
    const withAd = await resolveLandingPageAudits("tok", facts, { ...ctx(), creativeImages: [{ ref: "ad:0", image: "IMG" }] });
    expect(withAd[0].matched_ad).toBe(true);
    const without = await resolveLandingPageAudits("tok", facts, ctx());
    expect(without[0].matched_ad).toBe(false);
  });

  /**
   * ⚠️ HANDING OVER THE AD IS NOT THE SAME AS IT BEING USED. Reuse short-circuits before the read
   * runs, so a row stored by the campaign build compared the page against the product RECORD and
   * nothing else. Claiming otherwise puts "checked against this ad's own copy and picture" into the
   * analysis prompt for a check that never happened.
   */
  it("does NOT claim an ad match on a reused read, even though the ad was passed", async () => {
    resolvePageAuditMock.mockResolvedValue(ok({ reused: true }));
    const [page] = await resolveLandingPageAudits("tok", {
      ads: [leaker({ ref: "ad:0", linkUrl: "https://shop.com/serum", headline: "H", body: "B" })],
    }, { ...ctx(), creativeImages: [{ ref: "ad:0", image: "IMG" }] });
    expect(page.reused).toBe(true);
    expect(page.matched_ad).toBe(false);
    // The ad still went in — a fresh read would have used it, and that is what makes reuse the only
    // reason it did not.
    expect(resolvePageAuditMock.mock.calls[0][0].adCreative.image).toBe("IMG");
  });

  // Three destinations must not be three identical business queries, and the analyzer's own
  // business context wins when it has one.
  it("loads the business once for the whole walk, and only when not given one", async () => {
    await resolveLandingPageAudits("tok", {
      ads: [leaker({ ref: "ad:0", spend: 900, linkUrl: "https://shop.com/a" }), leaker({ ref: "ad:1", spend: 800, linkUrl: "https://shop.com/b" })],
    }, ctx());
    expect(loadAuditBusinessMock).toHaveBeenCalledTimes(1);

    loadAuditBusinessMock.mockClear();
    await resolveLandingPageAudits("tok", { ads: [leaker({ linkUrl: "https://shop.com/a" })] }, { ...ctx(), business: { business_name: "Given" } });
    expect(loadAuditBusinessMock).not.toHaveBeenCalled();
    expect(resolvePageAuditMock.mock.calls.at(-1)[0].business).toEqual({ business_name: "Given" });
  });
});

describe("resolveLandingPageAudits — what comes back", () => {
  it("carries the stored row and the reuse flag, so the report can open the read", async () => {
    resolvePageAuditMock.mockResolvedValue(ok({ row: { id: "audit-9" }, reused: true }));
    const [page] = await resolveLandingPageAudits("tok", { ads: [leaker({ linkUrl: "https://shop.com/serum" })] }, ctx());
    expect(page.readable).toBe(true);
    expect(page.row.id).toBe("audit-9");
    expect(page.reused).toBe(true);
    expect(page.audit.verdict).toBe("fix_first");
  });

  /** A page that could not be read must never cost the analysis — the leak is still real. */
  it("degrades a failed read to a marker rather than throwing", async () => {
    resolvePageAuditMock.mockRejectedValue(new Error("firecrawl down"));
    const [page] = await resolveLandingPageAudits("tok", { ads: [leaker({ linkUrl: "https://shop.com/x" })] }, ctx());
    expect(page.readable).toBe(false);
    expect(page.skipped_reason).toBe("read_error");
    expect(page.weak_stage).toBe("add_to_carts");
  });

  it("keeps a dead page as a marker but still hands back its stored row", async () => {
    resolvePageAuditMock.mockResolvedValue({ audit: { status: "dead" }, row: { id: "audit-dead" }, reused: false });
    const [page] = await resolveLandingPageAudits("tok", { ads: [leaker({ linkUrl: "https://shop.com/x" })] }, ctx());
    expect(page.readable).toBe(false);
    expect(page.skipped_reason).toBe("dead_page");
    // The dead page IS the finding, and it was stored — the owner can still open it.
    expect(page.row.id).toBe("audit-dead");
  });

  /**
   * A destination with no URL is only worth reporting for the WORST bleeder. On a minor leaker it
   * is noise that costs prompt space, and the pages that CAN be read still get read.
   */
  it("keeps a marker for the worst leaker's unreadable destination, then reads the real pages", async () => {
    const pages = await resolveLandingPageAudits("tok", {
      ads: [
        leaker({ ref: "ad:0", spend: 900, linkUrl: null, creativeId: null }),
        leaker({ ref: "ad:1", spend: 100, linkUrl: "https://shop.com/real" }),
      ],
    }, ctx());
    expect(pages[0].readable).toBe(false);
    expect(pages[0].skipped_reason).toBe("no_destination_url");
    expect(pages[1].readable).toBe(true);
    expect(pages[1].url).toBe("https://shop.com/real");
  });

  it("drops a non-web destination (an app deeplink) without reading it", async () => {
    const pages = await resolveLandingPageAudits("tok", {
      ads: [
        leaker({ ref: "ad:0", spend: 900, linkUrl: "myapp://deeplink" }),
        leaker({ ref: "ad:1", spend: 100, linkUrl: "https://shop.com/real" }),
      ],
    }, ctx());
    expect(pages[0].skipped_reason).toBe("not_a_web_page");
    expect(resolvePageAuditMock).toHaveBeenCalledTimes(1);
  });

  it("passes the owner's fix time so a read made before it is not reused", async () => {
    fixTimes.set("shop.com/real", "2026-10-08T12:00:00.000Z");
    const pages = await resolveLandingPageAudits("tok", { ads: [leaker({ linkUrl: "https://www.shop.com/real" })] }, ctx());
    expect(resolvePageAuditMock.mock.calls[0][0].notBefore).toBe("2026-10-08T12:00:00.000Z");
    expect(pages[0].fixed_at).toBe("2026-10-08T12:00:00.000Z");
  });

  it("reuses as before when the owner has marked no fix to the page", async () => {
    await resolveLandingPageAudits("tok", { ads: [leaker({ linkUrl: "https://shop.com/real" })] }, ctx());
    expect(resolvePageAuditMock.mock.calls[0][0].notBefore).toBeNull();
  });
});
