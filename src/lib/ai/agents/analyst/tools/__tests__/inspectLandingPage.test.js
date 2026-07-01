import { describe, it, expect } from "vitest";
import { createInspectLandingPageTool, buildModelContent } from "../inspectLandingPage";

describe("buildModelContent — the multimodal payload the model reads", () => {
  it("emits the page text then each screenshot tile as a media part", () => {
    const content = buildModelContent({
      url: "https://shop.com/serum",
      ad_name: "Studio Hero",
      markdown: "Glow Serum — brighter skin in 14 days",
      markdown_truncated: false,
      tiles: [new Uint8Array([1, 2, 3]), new Uint8Array([4, 5, 6])],
      tiles_truncated: false,
    });
    expect(content.type).toBe("content");
    const text = content.value[0];
    expect(text.type).toBe("text");
    expect(text.text).toContain("Glow Serum");
    expect(text.text).toContain("above the fold");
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
