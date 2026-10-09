import { describe, it, expect } from "vitest";
import { pickCandidate, isWebUrl, normalizeWebUrl } from "../landingPage";
import { gatherFacts } from "../gatherFacts";
import { buildSyntheticFresh, syntheticContext } from "../__fixtures__/syntheticCampaign";
import { __test__ } from "../reason";

const { buildLandingPageBlock } = __test__;

const ad = (over) => ({ ref: "ad:0", name: "Ad", spend: 100, funnel_graded: { weak_stage: null }, ...over });

describe("pickCandidate — landing-page audit trigger", () => {
  it("returns null when no ad leaks at a landing-or-deeper stage", () => {
    const facts = { ads: [ad({ funnel_graded: { weak_stage: "clicks" } }), ad({ funnel_graded: { weak_stage: null } })] };
    expect(pickCandidate(facts)).toBeNull();
  });

  it("ignores upper-funnel (impressions/clicks) leaks — the page can't explain those", () => {
    const facts = { ads: [ad({ funnel_graded: { weak_stage: "impressions" }, spend: 999 })] };
    expect(pickCandidate(facts)).toBeNull();
  });

  it("ranks by money lost (spend × leak severity), not raw spend", () => {
    const facts = {
      ads: [
        // Higher spend, but its worst step only grazes the benchmark (a winner) — should NOT win.
        ad({ ref: "ad:0", name: "Winner", spend: 9000, funnel_graded: { weak_stage: "purchases", weak_shortfall: 0.05 } }),
        // Lower spend, but a severe landing leak — the real money leak the page can explain.
        ad({ ref: "ad:1", name: "Bleeder", spend: 6000, funnel_graded: { weak_stage: "add_to_carts", weak_shortfall: 0.6 } }),
        // Highest spend, but an upper-funnel (clicks) leak — excluded; the page can't explain it.
        ad({ ref: "ad:2", name: "Upper", spend: 50000, funnel_graded: { weak_stage: "clicks", weak_shortfall: 0.9 } }),
      ],
    };
    expect(pickCandidate(facts).ref).toBe("ad:1");
  });

  it("includes a leads leak (lead-gen page) but excludes installs (app store)", () => {
    expect(pickCandidate({ ads: [ad({ funnel_graded: { weak_stage: "leads" } })] })).not.toBeNull();
    expect(pickCandidate({ ads: [ad({ funnel_graded: { weak_stage: "installs" } })] })).toBeNull();
  });
});

describe("normalizeWebUrl — a bare domain becomes scrapeable (the nomohaus.com bug)", () => {
  it("prepends https:// to a scheme-less domain so isWebUrl accepts it", () => {
    // The regression: a user pasted "nomohaus.com", isWebUrl rejected it, and the tool
    // refused before ever calling Firecrawl. Normalizing fixes it.
    expect(isWebUrl("nomohaus.com")).toBe(false);
    expect(normalizeWebUrl("nomohaus.com")).toBe("https://nomohaus.com");
    expect(isWebUrl(normalizeWebUrl("nomohaus.com"))).toBe(true);
  });

  it("handles www + a path, and trims whitespace", () => {
    expect(normalizeWebUrl("  www.shop.com/products/x  ")).toBe("https://www.shop.com/products/x");
  });

  it("leaves an already-schemed URL untouched", () => {
    expect(normalizeWebUrl("https://shop.com")).toBe("https://shop.com");
    expect(normalizeWebUrl("http://shop.com")).toBe("http://shop.com");
  });

  it("does NOT invent a URL from a non-web scheme or a bare word (isWebUrl still rejects)", () => {
    expect(isWebUrl(normalizeWebUrl("myapp://deeplink"))).toBe(false);
    expect(isWebUrl(normalizeWebUrl("homepage"))).toBe(false);
    expect(isWebUrl(normalizeWebUrl("just some text"))).toBe(false);
  });
});

describe("synthetic fixture wires the LP audit to the leaky ad", () => {
  it("pickCandidate selects Studio Hero Shot (the add-to-cart leak) with a real landing URL", () => {
    const facts = gatherFacts(buildSyntheticFresh(), syntheticContext());
    const cand = pickCandidate(facts);
    expect(cand).toBeTruthy();
    expect(cand.name).toBe("Studio Hero Shot");
    expect(cand.linkUrl).toMatch(/^https?:\/\//);
  });
});

describe("buildLandingPageBlock — the prompt text", () => {
  it("is empty when there is no landing page", () => {
    expect(buildLandingPageBlock(null)).toBe("");
  });

  it("tells the model to advise a manual check when the page could not be read", () => {
    const block = buildLandingPageBlock({
      scrapeable: false,
      url: "https://shop.com/x",
      weak_stage: "add_to_carts",
      ad_name: "Studio Hero",
      skipped_reason: "scrape_error",
    });
    expect(block).toContain("could not be read");
    expect(block).toContain("ADVISORY");
    expect(block).toContain("add_to_carts");
  });

  it("carries a finished read — verdict, findings and fixes — and points them at the leaking stage", () => {
    const block = buildLandingPageBlock({
      readable: true,
      url: "https://shop.com/serum",
      weak_stage: "add_to_carts",
      ad_name: "Studio Hero",
      matched_ad: true,
      reused: false,
      audit: {
        page_type: "a single-product page",
        verdict: "fix_first",
        summary: "Glow Serum reads clearly, but the price only appears in the cart.",
        findings: [{ severity: "critical", effort: "quick", issue: "Price is not on the page", fix: "Put $48 beside the Add to cart button" }],
        working: ["The hero keeps the ad's promise"],
      },
    });
    expect(block).toContain("https://shop.com/serum");
    expect(block).toContain("fix_first");
    expect(block).toContain("Price is not on the page");
    expect(block).toContain("Put $48 beside the Add to cart button");
    expect(block).toContain("add_to_carts");
    // The read checked the page against the ad itself — worth saying, because it is what makes
    // the match finding trustworthy rather than a guess off the product record.
    expect(block).toMatch(/against this ad's own copy and picture/i);
  });

  /**
   * ⚠️ THIS CALL NO LONGER SEES THE PAGE. It used to get the page's text and fourteen screenshots
   * and do the reading itself. Working from another model's findings while believing it looked is
   * how a report states a detail nobody read, with the authority of the numbers around it.
   */
  it("says plainly that this call did not look at the page", () => {
    const block = buildLandingPageBlock({
      readable: true,
      url: "https://shop.com/serum",
      weak_stage: "add_to_carts",
      audit: { verdict: "ready", findings: [], working: [] },
    });
    expect(block).toMatch(/did not see the page/i);
    expect(block).toMatch(/do NOT describe anything that is not below/i);
    // A read that found nothing says so, rather than leaving a gap the model fills.
    expect(block).toMatch(/found nothing wrong/i);
  });

  // A reused read is a real read, but the owner may have changed the page since — the model has to
  // know which one it is holding before it tells them the page is still broken.
  it("flags a reused read as the one on file", () => {
    const block = buildLandingPageBlock({
      readable: true,
      url: "https://shop.com/serum",
      weak_stage: "add_to_carts",
      reused: true,
      audit: { verdict: "ready", findings: [], working: [] },
    });
    expect(block).toMatch(/read on file from an earlier check, not one made for this analysis/i);
  });

  it("dates a reused read so the model knows how old it is", () => {
    const block = buildLandingPageBlock({
      readable: true,
      url: "https://shop.com/serum",
      reused: true,
      read_at: new Date(Date.now() - 3 * 86400000).toISOString(),
      audit: { verdict: "ready", findings: [], working: [] },
    });
    expect(block).toMatch(/3 days ago/);
    expect(block).toMatch(/page may have changed since/i);
  });

  it("says a fresh read came after the owner's fix", () => {
    const block = buildLandingPageBlock({
      readable: true,
      url: "https://shop.com/serum",
      fixed_at: "2026-10-08T12:00:00.000Z",
      audit: { verdict: "ready", findings: [], working: [] },
    });
    expect(block).toMatch(/read fresh for this analysis, made after the owner marked a fix to this page done on Oct 8/);
  });
});
