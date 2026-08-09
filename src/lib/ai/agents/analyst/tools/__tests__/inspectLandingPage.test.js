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
    expect(text).toMatch(/YOU CANNOT CHECK THIS/);
    expect(text).not.toContain("WHAT THESE ADS SELL AND PROMISE");
  });

  it("checks the page against the product record when a plan is in scope", () => {
    const text = textOf({
      url: "https://shop.com/serum",
      ...scraped,
      campaign: { objective: "SALES", selling: "Glow Serum", price: "$48.00" },
    });
    expect(text).not.toMatch(/YOU CANNOT CHECK THIS/);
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

    expect(text).not.toMatch(/YOU CANNOT CHECK THIS/);
    expect(text).toContain("Glow Serum");
    expect(text).toContain("$48.00"); // from the record's price_cents, never read off the page
    expect(text).toContain("20% off your first order");
  });

  it("stays honest when there is no plan and the model passes no ad copy", async () => {
    scrapeMock.mockResolvedValue(scraped);
    const tool = createInspectLandingPageTool({});
    const out = await tool.execute({ url: "https://shop.com/serum" });
    const text = tool.toModelOutput({ output: out }).value[0].text;
    expect(text).toMatch(/YOU CANNOT CHECK THIS/);
  });
});
