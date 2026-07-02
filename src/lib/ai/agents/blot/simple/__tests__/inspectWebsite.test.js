import { describe, it, expect, vi } from "vitest";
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
      tiles: [new Uint8Array([1, 2, 3]), new Uint8Array([4, 5, 6])],
      tiles_truncated: false,
    });
    expect(content.type).toBe("content");
    const text = content.value[0];
    expect(text.type).toBe("text");
    expect(text.text).toContain("Handmade candles");
    expect(text.text).toContain("above the fold");
    expect(text.text).toContain("homepage conversion"); // the owner's stated goal rides in
    const media = content.value.filter((p) => p.type === "media");
    expect(media).toHaveLength(2);
    expect(media[0].mediaType).toBe("image/jpeg");
    expect(typeof media[0].data).toBe("string"); // base64
  });

  it("handles a text-only page (no tiles) without a media part", () => {
    const content = buildModelContent({ url: "https://x.com", markdown: "hello", tiles: [] });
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
