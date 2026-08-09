import { describe, it, expect, vi } from "vitest";

const scrapeMock = vi.fn();
vi.mock("@/services/analysis/onDemand/landingPage", async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, scrapeLandingPage: (...a) => scrapeMock(...a) };
});

const { createInspectLandingPageTool, buildModelContent } = await import("../inspectLandingPage");

describe("buildModelContent — the multimodal payload the model reads", () => {
  it("emits the page text then each screenshot tile as a media part", () => {
    const content = buildModelContent({
      url: "https://shop.com/serum",
      ad_name: "Studio Hero",
      markdown: "Glow Serum — brighter skin in 14 days",
      markdown_truncated: false,
      viewports: { mobile: { tiles: [new Uint8Array([1, 2, 3]), new Uint8Array([4, 5, 6])], tiles_truncated: false } },
    });
    expect(content.type).toBe("content");
    const text = content.value[0];
    expect(text.type).toBe("text");
    expect(text.text).toContain("Glow Serum");
    expect(text.text).toContain("before scrolling");
    const media = content.value.filter((p) => p.type === "media");
    expect(media).toHaveLength(2);
    expect(media[0].mediaType).toBe("image/jpeg");
    expect(typeof media[0].data).toBe("string"); // base64
  });

  it("handles a text-only page (no tiles) without a media part", () => {
    const content = buildModelContent({ url: "https://x.com", markdown: "hello", viewports: {} });
    expect(content.value.some((p) => p.type === "media")).toBe(false);
  });
});

describe("inspect_landing_page tool — non-web destinations", () => {
  it("refuses a non-web URL and tells the model to advise a manual check", async () => {
    const tool = createInspectLandingPageTool();
    const out = await tool.execute({ url: "myapp://deeplink" });
    expect(out.ok).toBe(false);

    // ai@6 calls toModelOutput with a WRAPPER { output }. The result must be the manual-check
    // fallback text with NO screenshot — the regression guard for the destructure bug.
    const model = tool.toModelOutput({ output: out });
    expect(model.type).toBe("content");
    expect(model.value.some((p) => p.type === "media")).toBe(false);
    expect(model.value[0].text).toMatch(/check|manual|lead form|app|in-app/i);
  });
});

/**
 * The most expensive page defect is the page not delivering what the AD said. This tool used to
 * hand the model an objective and nothing else — which reads as context but isn't, because it
 * flipped the MATCH check ON with nothing to compare the page against. The model then answered
 * "does this page match the ad" from the page itself, which only proves the page agrees with
 * itself. These pin that MATCH is claimed only when something real grounds it.
 */
describe("what makes the match check honest", () => {
  const scraped = { markdown: "Glow Serum $48", markdown_truncated: false, tiles: [], tiles_truncated: false, viewports: {} };
  const textOf = (r) => buildModelContent(r).value[0].text;

  it("does not claim a match check from an objective alone", () => {
    const text = textOf({ url: "https://shop.com/serum", ...scraped, campaign: { objective: "SALES" } });
    expect(text).toMatch(/have NOT been told what these ads sell/i);
    expect(text).not.toContain("WHAT THESE ADS SELL AND PROMISE");
  });

  it("checks the page against the product record when a plan is in scope", () => {
    const text = textOf({
      url: "https://shop.com/serum",
      ...scraped,
      campaign: { objective: "SALES", selling: "Glow Serum", price: "$48.00" },
    });
    expect(text).not.toMatch(/have NOT been told what these ads sell/i);
    expect(text).toContain("Glow Serum");
    expect(text).toContain("$48.00");
  });

  it("checks the page against the ad's own promise when the model passes it", () => {
    const text = textOf({
      url: "https://shop.com/serum",
      ...scraped,
      campaign: { ad_promise: "Free UK delivery, 20% off your first order" },
    });
    expect(text).toContain("Free UK delivery, 20% off your first order");
    expect(text).toMatch(/THAT specific sentence/i);
  });

  it("reads the product off the plan, so the price compared against is the owner's, not the page's", async () => {
    scrapeMock.mockResolvedValue(scraped);
    const tool = createInspectLandingPageTool({
      plan: { plan_data: { objective: "SALES", product_focus: { name: "Glow Serum", price_cents: 4800 } } },
    });
    const out = await tool.execute({ url: "https://shop.com/serum", ad_promise: "20% off your first order" });
    const text = tool.toModelOutput({ output: out }).value[0].text;

    expect(text).not.toMatch(/have NOT been told what these ads sell/i);
    expect(text).toContain("Glow Serum");
    expect(text).toContain("$48.00"); // from the record's price_cents, never read off the page
    expect(text).toContain("20% off your first order");
  });

  it("stays honest when there is no plan and the model passes no ad copy", async () => {
    scrapeMock.mockResolvedValue(scraped);
    const tool = createInspectLandingPageTool({});
    const out = await tool.execute({ url: "https://shop.com/serum" });
    const text = tool.toModelOutput({ output: out }).value[0].text;
    expect(text).toMatch(/have NOT been told what these ads sell/i);
  });
});

// A campaign whose ads have stopped running carries no "Link URL" anywhere in context. Observed
// live on an archived campaign: Blot answered "how is my landing page?" by asking the owner to
// paste the URL of their own product page, which it could have resolved from the plan.
describe("resolving a destination when no ad is running", () => {
  const plan = {
    plan_data: {
      objective: "OUTCOME_LEADS",
      product_focus: { name: "Ellie Pad", price_cents: 3700, landing_url: "https://shop.com/ellie-pad" },
    },
  };

  it("falls back to the plan's destination when the model passes no URL", async () => {
    scrapeMock.mockResolvedValueOnce({ markdown: "The Ellie Pad, $37", tiles: [], viewports: {} });
    const tool = createInspectLandingPageTool({ plan });
    const out = await tool.execute({});
    expect(out.ok).toBe(true);
    expect(out.inspected_url).toBe("https://shop.com/ellie-pad");
    expect(scrapeMock).toHaveBeenCalledWith("https://shop.com/ellie-pad");
  });

  it("still prefers an explicit URL, since a running ad's link beats the plan's", async () => {
    scrapeMock.mockResolvedValueOnce({ markdown: "x", tiles: [], viewports: {} });
    const tool = createInspectLandingPageTool({ plan });
    const out = await tool.execute({ url: "https://shop.com/from-the-ad" });
    expect(out.inspected_url).toBe("https://shop.com/from-the-ad");
  });

  it("keeps the plan's product grounding on the fallback read", async () => {
    scrapeMock.mockResolvedValueOnce({ markdown: "The Ellie Pad, $37", tiles: [], viewports: {} });
    const tool = createInspectLandingPageTool({ plan });
    const out = await tool.execute({});
    const text = tool.toModelOutput({ output: out }).value[0].text;
    expect(text).toContain("Ellie Pad");
    expect(text).toContain("$37.00");
  });

  it("says what it needs when there is genuinely no destination anywhere", async () => {
    scrapeMock.mockClear();
    const tool = createInspectLandingPageTool({ plan: { plan_data: {} } });
    const out = await tool.execute({});
    expect(out.ok).toBe(false);
    expect(out.reason).toMatch(/no destination/i);
    // The point of the guard: it must not scrape "undefined" or fall through to a network call.
    expect(scrapeMock).not.toHaveBeenCalled();
  });
});

// The case that sent this whole thread: a campaign imported from Meta, never planned in Blot, with
// a product linked by hand in the panel. There is no campaign_plans row, so no plan landing_url —
// the linked product row is the only place a destination exists. Blot answered "there's no product
// linked to this campaign" while the panel showed one.
describe("a campaign imported from Meta, with a hand-linked product", () => {
  const productRow = { product_url: "https://shop.com/ellie-pad" };
  const makeSupabase = (campaignRow, product = productRow) => {
    const calls = [];
    const builder = (table) => {
      const q = {
        select: () => q,
        eq: (col, val) => { calls.push(`${table}.${col}=${val}`); return q; },
        maybeSingle: async () => ({ data: table === "campaigns" ? campaignRow : product }),
      };
      return q;
    };
    return { from: builder, _calls: calls };
  };

  it("resolves the destination from the linked product when there is no plan at all", async () => {
    scrapeMock.mockClear();
    scrapeMock.mockResolvedValueOnce({ markdown: "The Ellie Pad, $37", tiles: [], viewports: {} });
    const supabase = makeSupabase({ product_id: "prod-1" });
    const tool = createInspectLandingPageTool({
      supabase, userId: "u1", activeCampaignId: "120200000000000000", plan: null,
    });
    const out = await tool.execute({});
    expect(out.ok).toBe(true);
    expect(out.inspected_url).toBe("https://shop.com/ellie-pad");
  });

  // An imported campaign is keyed by its Meta id, not a UUID. Looking it up by `id` finds nothing.
  it("looks an imported campaign up by its Meta id, not by id", async () => {
    scrapeMock.mockClear();
    scrapeMock.mockResolvedValueOnce({ markdown: "x", tiles: [], viewports: {} });
    const supabase = makeSupabase({ product_id: "prod-1" });
    const tool = createInspectLandingPageTool({
      supabase, userId: "u1", activeCampaignId: "120200000000000000",
    });
    await tool.execute({});
    expect(supabase._calls).toContain("campaigns.meta_campaign_id=120200000000000000");
  });

  it("uses the id column for a Blot campaign's UUID", async () => {
    scrapeMock.mockClear();
    scrapeMock.mockResolvedValueOnce({ markdown: "x", tiles: [], viewports: {} });
    const supabase = makeSupabase({ product_id: "prod-1" });
    const tool = createInspectLandingPageTool({
      supabase, userId: "u1", activeCampaignId: "3f2504e0-4f89-41d3-9a0c-0305e82c3301",
    });
    await tool.execute({});
    expect(supabase._calls).toContain("campaigns.id=3f2504e0-4f89-41d3-9a0c-0305e82c3301");
  });

  it("says so plainly when the linked product has no URL on it", async () => {
    scrapeMock.mockClear();
    const supabase = makeSupabase({ product_id: "prod-1" }, { product_url: null });
    const tool = createInspectLandingPageTool({ supabase, userId: "u1", activeCampaignId: "1202" });
    const out = await tool.execute({});
    expect(out.ok).toBe(false);
    expect(out.reason).toMatch(/no destination/i);
    expect(scrapeMock).not.toHaveBeenCalled();
  });

  // A failing lookup must degrade to "ask the owner", never take the turn down with it.
  it("survives a database error", async () => {
    scrapeMock.mockClear();
    const supabase = { from: () => { throw new Error("connection reset"); } };
    const tool = createInspectLandingPageTool({ supabase, userId: "u1", activeCampaignId: "1202" });
    const out = await tool.execute({});
    expect(out.ok).toBe(false);
    expect(out.reason).toMatch(/no destination/i);
  });
});

// A 404 is a readable page. Shopify's "Page not found" screen has the store header, a search box
// and product links, so a page read of one comes back with confident findings about a template no
// customer was meant to convert on. Observed live: the model mistyped a URL it copied out of the
// prompt, read the 404, and told the owner the URL saved on their product was broken.
describe("a dead link is not a bad landing page", () => {
  const dead = { markdown: "Page not found. Continue shopping.", tiles: [], viewports: {}, http_status: 404 };
  const alive = { markdown: "The Ellie Pad, $37", tiles: [], viewports: {}, http_status: 200 };
  const onFile = "https://shop.com/products/ellie-pad";
  const plan = { plan_data: { product_focus: { name: "Ellie Pad", landing_url: onFile } } };

  it("reads the address on file when the one asked for is dead", async () => {
    scrapeMock.mockClear();
    scrapeMock.mockResolvedValueOnce(dead).mockResolvedValueOnce(alive);
    const tool = createInspectLandingPageTool({ plan });
    const out = await tool.execute({ url: "https://shop.com/ellie-pad-typo" });
    expect(out.ok).toBe(true);
    expect(out.inspected_url).toBe(onFile);
    expect(out.requested_url).toBe("https://shop.com/ellie-pad-typo");
  });

  // Without this the model reports "the URL on file is broken" about a URL that is fine.
  it("tells the model it mistyped, rather than leaving it to guess", async () => {
    scrapeMock.mockClear();
    scrapeMock.mockResolvedValueOnce(dead).mockResolvedValueOnce(alive);
    const tool = createInspectLandingPageTool({ plan });
    const out = await tool.execute({ url: "https://shop.com/ellie-pad-typo" });
    const text = tool.toModelOutput({ output: out }).value[0].text;
    expect(text).toMatch(/you mistyped it/i);
    expect(text).toMatch(/do NOT tell the owner their saved URL is broken/i);
  });

  it("refuses to review the 404 when nothing on file rescues it", async () => {
    scrapeMock.mockClear();
    scrapeMock.mockResolvedValue(dead);
    const tool = createInspectLandingPageTool({});
    const out = await tool.execute({ url: "https://shop.com/gone" });
    expect(out.ok).toBe(false);
    expect(out.reason).toMatch(/404/);
    expect(out.reason).toMatch(/dead end|isn't there/i);
  });

  // A live ad pointing at a dead link is a real, expensive finding. The recovery must not bury it.
  it("still refuses when the address on file is dead too", async () => {
    scrapeMock.mockClear();
    scrapeMock.mockResolvedValue(dead);
    const tool = createInspectLandingPageTool({ plan });
    const out = await tool.execute({ url: "https://shop.com/gone" });
    expect(out.ok).toBe(false);
    expect(out.reason).toMatch(/404/);
  });

  it("leaves a healthy page completely alone", async () => {
    scrapeMock.mockClear();
    scrapeMock.mockResolvedValueOnce(alive);
    const tool = createInspectLandingPageTool({ plan });
    const out = await tool.execute({ url: "https://shop.com/some-other-page" });
    expect(out.ok).toBe(true);
    expect(out.inspected_url).toBe("https://shop.com/some-other-page");
    expect(out.requested_url).toBeUndefined();
    expect(scrapeMock).toHaveBeenCalledTimes(1); // no speculative second fetch
  });

  // Firecrawl does not always report a status. Refusing to read a page because we could not
  // confirm it exists would break the common case to guard the rare one.
  it("treats an unknown status as fine", async () => {
    scrapeMock.mockClear();
    scrapeMock.mockResolvedValueOnce({ markdown: "hello", tiles: [], viewports: {} });
    const tool = createInspectLandingPageTool({});
    const out = await tool.execute({ url: "https://shop.com/p" });
    expect(out.ok).toBe(true);
  });
});
