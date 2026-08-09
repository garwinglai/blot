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

  it("embeds the page text and says section 1 is what a visitor sees first when scrapeable", () => {
    const block = buildLandingPageBlock({
      scrapeable: true,
      url: "https://shop.com/serum",
      weak_stage: "add_to_carts",
      ad_name: "Studio Hero",
      markdown: "Glow Serum — brighter skin in 14 days",
      markdown_truncated: false,
      viewports: {
        mobile: { tiles: [new Uint8Array([1]), new Uint8Array([2])], tiles_truncated: false },
        desktop: { tiles: [new Uint8Array([3])], tiles_truncated: false },
      },
    });
    expect(block).toContain("https://shop.com/serum");
    expect(block).toContain("Glow Serum");
    expect(block).toContain("before scrolling");
    // Both devices named, and the numbering caveat that makes a section number mean something.
    expect(block).toContain("a PHONE and a DESKTOP");
    expect(block).toMatch(/numbering restarts for each device/i);
  });
});
