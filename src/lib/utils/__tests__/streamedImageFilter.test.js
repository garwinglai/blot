import { describe, it, expect } from "vitest";
import { createStreamedImageFilter } from "../streamedImageFilter";

const ID = "b7c1e0a2-9f3d-4c5e-8a11-2d6f0e4b7c91";
const URL = `https://xyz.supabase.co/storage/v1/object/sign/generated/${ID}.png?token=abc_-def`;

// Feed the text one character at a time — the worst case for a filter that has
// to decide mid-token, and close to how the model actually streams.
function streamChars(text, entries = [{ id: ID, url: URL }]) {
  const f = createStreamedImageFilter(() => entries);
  let out = "";
  for (const ch of text) out += f.feed(ch);
  return out + f.flush();
}

describe("createStreamedImageFilter", () => {
  it("never emits any part of a generated image's markdown or URL", () => {
    const out = streamChars(`Here's the ad.\n\n![Your ad](${URL})\n\nWant it warmer?`);
    expect(out).not.toContain("http");
    expect(out).not.toContain("![");
    expect(out).toContain("Here's the ad.");
    expect(out).toContain("Want it warmer?");
  });

  it("passes through inline images that are not this turn's generated result", () => {
    const logo = "![logo](https://cdn.example.com/logo.png)";
    expect(streamChars(`Your brand uses ${logo} on ads.`)).toContain(logo);
  });

  it("leaves ordinary prose, exclamation marks, and links alone", () => {
    const text = "Nice! That worked. See [the plan](/panel/plan) for the math.";
    expect(streamChars(text)).toBe(text);
  });

  it("releases an unclosed image opener instead of swallowing the reply", () => {
    expect(streamChars("Almost there ![Your ad](https://cut-off")).toContain("Almost there");
    expect(streamChars("A stray ![bracket] in prose")).toBe("A stray ![bracket] in prose");
  });

  it("drops the generated image but keeps a second, unrelated one", () => {
    const out = streamChars(`![Your ad](${URL}) next to ![logo](https://cdn.example.com/l.png)`);
    expect(out).not.toContain(URL);
    expect(out).toContain("https://cdn.example.com/l.png");
  });

  it("emits everything when the turn generated no images", () => {
    const text = `Reference: ![shot](${URL})`;
    expect(streamChars(text, [])).toBe(text);
  });

  it("matches on the entry id when the URL was reissued with a fresh token", () => {
    const reissued = `https://xyz.supabase.co/storage/v1/object/sign/generated/${ID}.png?token=zzz`;
    const out = streamChars(`Done. ![Your ad](${reissued})`, [{ id: ID, url: URL }]);
    expect(out).not.toContain(reissued);
    expect(out.trim()).toBe("Done.");
  });
});
