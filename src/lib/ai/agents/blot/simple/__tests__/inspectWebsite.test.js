import { describe, it, expect, vi, beforeEach } from "vitest";
import { createInspectWebsiteTool, buildModelContent } from "../inspectWebsite";

// Mock only the network scrape; keep isWebUrl + normalizeWebUrl real so the normalization
// path is exercised end-to-end without hitting Firecrawl.
vi.mock("@/services/analysis/onDemand/landingPage", async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    scrapeLandingPage: vi.fn(async () => ({
      markdown: "Hero copy",
      markdown_truncated: false,
      tiles: [new Uint8Array([1])],
      tiles_truncated: false,
      viewports: {
        mobile: { tiles: [new Uint8Array([1])], tiles_truncated: false },
        desktop: { tiles: [new Uint8Array([2])], tiles_truncated: false },
      },
    })),
  };
});
import { scrapeLandingPage } from "@/services/analysis/onDemand/landingPage";

describe("buildModelContent — the multimodal payload the model reads", () => {
  it("emits the page text then each screenshot tile as a media part", () => {
    const content = buildModelContent({
      url: "https://mystore.com",
      goal: "homepage conversion",
      markdown: "Handmade candles — poured in small batches",
      markdown_truncated: false,
      viewports: { mobile: { tiles: [new Uint8Array([1, 2, 3]), new Uint8Array([4, 5, 6])], tiles_truncated: false } },
    });
    expect(content.type).toBe("content");
    const text = content.value[0];
    expect(text.type).toBe("text");
    expect(text.text).toContain("Handmade candles");
    expect(text.text).toContain("before scrolling");
    expect(text.text).toContain("homepage conversion"); // the owner's stated goal rides in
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

describe("inspect_website tool — bare-domain regression (nomohaus.com)", () => {
  it("normalizes a scheme-less domain and scrapes it instead of refusing", async () => {
    const tool = createInspectWebsiteTool();
    const out = await tool.execute({ url: "nomohaus.com" });
    expect(out.ok).toBe(true);
    expect(out.inspected_url).toBe("https://nomohaus.com");
    expect(scrapeLandingPage).toHaveBeenCalledWith("https://nomohaus.com");
    // the model gets the scraped page, not a refusal
    const model = tool.toModelOutput({ output: out });
    expect(model.value.some((p) => p.type === "media")).toBe(true);
  });
});

describe("inspect_website tool — non-web URLs", () => {
  it("refuses a non-web URL and tells the model no screenshot came back", async () => {
    const tool = createInspectWebsiteTool();
    const out = await tool.execute({ url: "myapp://deeplink" });
    expect(out.ok).toBe(false);

    // ai@6 calls toModelOutput with a WRAPPER { output }. The result must be the fallback text
    // with NO screenshot — the regression guard for the destructure bug.
    const model = tool.toModelOutput({ output: out });
    expect(model.type).toBe("content");
    expect(model.value.some((p) => p.type === "media")).toBe(false);
    expect(model.value[0].text).toMatch(/open|link|http/i);
  });
});

describe("inspect_website tool — a dead address is never reviewed", () => {
  // A 404 comes back as a perfectly readable page: a Shopify "Page not found" screen carries the
  // store header, a search box and product links. Reviewed as if it were the landing page, the
  // findings are confident, specific, and entirely about the store's error template. The other two
  // page-reading surfaces have always guarded this; this one did not.
  beforeEach(() => vi.clearAllMocks());

  it("refuses a 404 instead of reviewing the error template, and names the status", async () => {
    scrapeLandingPage.mockResolvedValueOnce({
      markdown: "Page not found. Search our store. Shop all products.",
      markdown_truncated: false,
      http_status: 404,
      tiles: [new Uint8Array([1])],
      tiles_truncated: false,
      viewports: { mobile: { tiles: [new Uint8Array([1])], tiles_truncated: false } },
    });
    const tool = createInspectWebsiteTool();
    const out = await tool.execute({ url: "https://nomohaus.com/products/typo" });

    expect(out.ok).toBe(false);
    expect(out.reason).toContain("404");
    // The model must get the refusal, NOT the screenshots of the 404 screen.
    const model = tool.toModelOutput({ output: out });
    expect(model.value.some((p) => p.type === "media")).toBe(false);
  });

  it("still reads a live page when the server reports a status it is happy with", async () => {
    scrapeLandingPage.mockResolvedValueOnce({
      markdown: "Hero copy",
      markdown_truncated: false,
      http_status: 200,
      tiles: [new Uint8Array([1])],
      tiles_truncated: false,
      viewports: { mobile: { tiles: [new Uint8Array([1])], tiles_truncated: false } },
    });
    const tool = createInspectWebsiteTool();
    const out = await tool.execute({ url: "https://nomohaus.com" });
    expect(out.ok).toBe(true);
  });

  it("reads the page when the scraper reported no status at all", async () => {
    // Firecrawl does not always report one. Refusing on an unknown status would break the common
    // case to guard the rare one.
    const tool = createInspectWebsiteTool();
    const out = await tool.execute({ url: "https://nomohaus.com" });
    expect(out.ok).toBe(true);
  });
});

describe("which product this page is selling", () => {
  // The match check only earns its keep if the price comes from the RECORD. A price the model
  // recalled would just agree with whatever the page says, which is not a check at all.
  const maybeSingle = vi.fn();
  const eq = vi.fn(() => ({ eq, maybeSingle }));
  const ctx = (over = {}) => ({
    supabase: { from: () => ({ select: () => ({ eq, maybeSingle }) }) },
    userId: "u1",
    ...over,
  });
  const PRODUCT_ID = "11111111-2222-3333-4444-555555555555";

  const contextTextOf = (tool, out) =>
    tool.toModelOutput({ output: out }).value.find((p) => p.type === "text").text;

  beforeEach(() => {
    vi.clearAllMocks();
    maybeSingle.mockResolvedValue({ data: { id: PRODUCT_ID, title: "Ellie Pad", price_cents: 3495 } });
  });

  it("reads the real price off the product record when given an id", async () => {
    const tool = createInspectWebsiteTool(ctx());
    const out = await tool.execute({ url: "https://nomohaus.com", product_id: PRODUCT_ID });
    const text = contextTextOf(tool, out);
    expect(text).toContain("Ellie Pad");
    expect(text).toContain("$34.95"); // from the DB, not the page
  });

  it("falls back to the product @-mentioned earlier in the conversation", async () => {
    const tool = createInspectWebsiteTool(ctx({ mentionScope: { activeProductId: PRODUCT_ID } }));
    const out = await tool.execute({ url: "https://nomohaus.com" });
    expect(contextTextOf(tool, out)).toContain("Ellie Pad");
  });

  it("ignores a product_id that isn't a real id rather than querying on junk", async () => {
    const tool = createInspectWebsiteTool(ctx());
    const out = await tool.execute({ url: "https://nomohaus.com", product_id: "the ellie pad" });
    expect(maybeSingle).not.toHaveBeenCalled();
    expect(contextTextOf(tool, out)).toMatch(/have NOT been told what they sell/i);
  });

  it("tells the model it cannot verify the match when no product is known", async () => {
    const tool = createInspectWebsiteTool(ctx());
    const out = await tool.execute({ url: "https://nomohaus.com" });
    const text = contextTextOf(tool, out);
    expect(text).toMatch(/have NOT been told what they sell/i);
    expect(text).toMatch(/naming the product would let you/i);
  });

  it("does not claim a product when the id belongs to someone else", async () => {
    maybeSingle.mockResolvedValue({ data: null });
    const tool = createInspectWebsiteTool(ctx());
    const out = await tool.execute({ url: "https://nomohaus.com", product_id: PRODUCT_ID });
    expect(contextTextOf(tool, out)).toMatch(/have NOT been told what they sell/i);
  });
});
