import { describe, it, expect } from "vitest";
import { stripGeneratedImageMarkdown } from "../sanitizeContent";

const URL =
  "https://store.supabase.co/storage/v1/object/sign/assets/abc/chat-generated/conv/bfa53626-d4b5-4dfb-9487-0308f426571e.png?token=eyJhbGc";
const ENTRY = { id: "bfa53626-d4b5-4dfb-9487-0308f426571e", url: URL };

describe("stripGeneratedImageMarkdown", () => {
  it("removes the markdown image the model echoed for a generated result", () => {
    const text = `The pad is placed in the scene.\n\n![Composed image](${URL})`;
    const out = stripGeneratedImageMarkdown(text, [ENTRY]);
    expect(out).toBe("The pad is placed in the scene.");
    expect(out).not.toContain("![");
  });

  it("matches by entry id even when the URL's token differs", () => {
    const reissued = URL.replace("eyJhbGc", "DIFFERENT_TOKEN_99");
    const text = `Here you go.\n\n![x](${reissued})`;
    expect(stripGeneratedImageMarkdown(text, [ENTRY])).toBe("Here you go.");
  });

  it("leaves inline images that are NOT generated results untouched", () => {
    const text = "Your brand uses ![logo:Acme](https://cdn.example.com/logo.png) on ads.";
    expect(stripGeneratedImageMarkdown(text, [ENTRY])).toBe(text);
  });

  it("is a no-op when the turn produced no generated images", () => {
    const text = `Narration.\n\n![Composed image](${URL})`;
    expect(stripGeneratedImageMarkdown(text, [])).toBe(text);
    expect(stripGeneratedImageMarkdown(text, null)).toBe(text);
  });

  it("strips only the duplicate, keeping other inline images", () => {
    const text = `See ![logo:Acme](https://cdn.example.com/logo.png) and ![Composed image](${URL}) now.`;
    const out = stripGeneratedImageMarkdown(text, [ENTRY]);
    expect(out).toContain("logo.png");
    expect(out).not.toContain(URL);
  });

  it("handles empty text", () => {
    expect(stripGeneratedImageMarkdown("", [ENTRY])).toBe("");
  });
});
