import { describe, it, expect } from "vitest";
import { createInspectWebsiteTool, buildModelContent } from "../inspectWebsite";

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
