import { describe, it, expect } from "vitest";
import { parseContent } from "../parseContent";

describe("parseContent", () => {
  it("matches multi-word product titles in full", () => {
    const content = "Compare @The Draft Snowboard and @The Hidden Snowboard";
    const products = [
      { id: "1", title: "The Draft Snowboard" },
      { id: "2", title: "The Hidden Snowboard" },
      { id: "3", title: "The Minimal Snowboard" },
    ];
    const parts = parseContent(content, { products });
    const mentions = parts.filter((p) => p.type === "mention");
    expect(mentions).toHaveLength(2);
    expect(mentions[0].content).toBe("@The Draft Snowboard");
    expect(mentions[0].mentionType).toBe("product");
    expect(mentions[0].unresolved).toBeUndefined();
    expect(mentions[1].content).toBe("@The Hidden Snowboard");
  });

  it("falls back to unresolved when products is missing", () => {
    const content = "Hey @TheDraft";
    const parts = parseContent(content, {});
    const mention = parts.find((p) => p.type === "mention");
    expect(mention?.unresolved).toBe(true);
    expect(mention?.content).toBe("@TheDraft");
  });

  it("longest label wins on ambiguous prefixes", () => {
    const content = "Want @Snowboard Pro for cold prospecting";
    const products = [
      { id: "a", title: "Snowboard" },
      { id: "b", title: "Snowboard Pro" },
    ];
    const parts = parseContent(content, { products });
    const m = parts.find((p) => p.type === "mention");
    expect(m?.content).toBe("@Snowboard Pro");
  });
});
