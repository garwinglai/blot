import { describe, it, expect } from "vitest";
import { annotateMessageWithImages, enrichHistoryWithImages } from "../imageAnnotations";

describe("annotateMessageWithImages", () => {
  it("returns content unchanged when no images", () => {
    expect(annotateMessageWithImages("hi", [])).toBe("hi");
    expect(annotateMessageWithImages("hi", undefined)).toBe("hi");
  });

  it("appends image URLs so the LLM can pass them to tools", () => {
    const out = annotateMessageWithImages("remove the bg", ["https://x/a.png"]);
    expect(out).toContain("remove the bg");
    expect(out).toContain("https://x/a.png");
    expect(out).toContain("image_1");
  });

  it("uses the @product label when available", () => {
    const out = annotateMessageWithImages(
      "edit this",
      ["https://x/a.png"],
      [{ url: "https://x/a.png", imageName: "PetBed" }],
    );
    expect(out).toContain("@PetBed: https://x/a.png");
  });
});

describe("enrichHistoryWithImages", () => {
  it("appends image URLs to prior user messages that had them", () => {
    const out = enrichHistoryWithImages([
      { role: "user", content: "look at this", metadata: { image_urls: ["https://x/p.png"] } },
      { role: "assistant", content: "ok" },
    ]);
    expect(out[0].content).toContain("https://x/p.png");
    expect(out[1]).toEqual({ role: "assistant", content: "ok" });
  });

  it("passes through messages without images and strips metadata", () => {
    const out = enrichHistoryWithImages([{ role: "user", content: "hi", metadata: { foo: 1 } }]);
    expect(out[0]).toEqual({ role: "user", content: "hi" });
  });
});
