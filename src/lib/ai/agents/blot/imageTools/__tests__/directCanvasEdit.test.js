/**
 * The canvas editor's job is mostly to NOT wreck the image.
 *
 * Someone opens a finished ad with a small change in mind. So the deterministic
 * half of this is: a surgical edit gets the preserve lock, a styling edit
 * doesn't (locking it would fight the request), and the user's exact words
 * survive either way. "by 3 get 1 free" renders with the typo, because it is
 * their copy and not a draft to improve.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

const generateObjectWithFallback = vi.fn();
vi.mock("@/lib/ai", () => ({
  generateObjectWithFallback: (...args) => generateObjectWithFallback(...args),
}));

const { directCanvasEdit, canvasEditSchema } = await import("../directCanvasEdit");

const ok = (object) => generateObjectWithFallback.mockResolvedValue({ object });
const run = (prompt = "add text, by 3 get 1 free") =>
  directCanvasEdit({ prompt, imageUrl: "https://img", brand: { colors: ["#BF605B"], typography: [{ family: "Canela" }] } });

beforeEach(() => generateObjectWithFallback.mockReset());

describe("surgical edits", () => {
  it("get the preserve lock, so a lighting fix can't restage the shot", async () => {
    ok({ scope: "surgical", instruction: "Increase the exposure slightly." });
    const out = await run("make brighter");
    expect(out.instruction).toContain("Change only what this instruction asks for");
    expect(out.scope).toBe("surgical");
  });
});

describe("styling edits", () => {
  it("do NOT get the preserve lock — it would fight the change they asked for", async () => {
    ok({ scope: "styling", instruction: "Set the headline on staggered blocks.", text_to_render: "by 3 get 1 free" });
    const out = await run();
    expect(out.instruction).not.toContain("Change only what this instruction asks for");
  });

  it("hold added text to the same craft floor generated ads get", async () => {
    ok({ scope: "styling", instruction: "Set the headline on staggered blocks reading by 3 get 1 free.", text_to_render: "by 3 get 1 free" });
    expect((await run()).instruction).toMatch(/large enough to read/);
  });
});

describe("the user's exact words", () => {
  it("are re-appended when the model paraphrased them", async () => {
    // Their typo is their copy. "buy 3 get 1 free" is a different ad.
    ok({ scope: "styling", instruction: "Add a headline reading buy 3 get 1 free.", text_to_render: "by 3 get 1 free" });
    const out = await run();
    expect(out.instruction).toContain('must read exactly "by 3 get 1 free"');
  });

  it("are left alone when the model already used them verbatim", async () => {
    ok({ scope: "styling", instruction: 'A plate reading "by 3 get 1 free" in the upper third.', text_to_render: "by 3 get 1 free" });
    const out = await run();
    expect(out.instruction).not.toContain("must read exactly");
  });

  it("tolerate punctuation and case drift, which are not dropped words", async () => {
    ok({ scope: "styling", instruction: "A plate reading BY 3 GET 1 FREE.", text_to_render: "by 3 get 1 free" });
    expect((await run()).instruction).not.toContain("must read exactly");
  });
});

describe("degrading honestly", () => {
  it("returns null on failure so the caller falls back to the template", async () => {
    generateObjectWithFallback.mockRejectedValueOnce(new Error("rate limited"));
    expect(await run()).toBeNull();
  });

  it("returns null on an empty instruction", async () => {
    ok({ scope: "surgical", instruction: "   " });
    expect(await run()).toBeNull();
  });

  it("does not call the model with no prompt or no image", async () => {
    expect(await directCanvasEdit({ prompt: "", imageUrl: "https://img" })).toBeNull();
    expect(await directCanvasEdit({ prompt: "x", imageUrl: null })).toBeNull();
    expect(generateObjectWithFallback).not.toHaveBeenCalled();
  });
});

describe("what the model is asked", () => {
  it("sees the image, not just the words", async () => {
    ok({ scope: "surgical", instruction: "x" });
    await run();
    const content = generateObjectWithFallback.mock.calls[0][1].messages[0].content;
    expect(content.some((c) => c.type === "image" && c.image === "https://img")).toBe(true);
  });

  it("is told to default to surgical, because a needless restyle is the real risk", () => {
    const scope = canvasEditSchema.shape.scope.description;
    expect(scope).toMatch(/When in doubt, surgical/);
  });

  it("gets the brand palette and the treatment menu", async () => {
    ok({ scope: "styling", instruction: "x" });
    await run();
    const text = generateObjectWithFallback.mock.calls[0][1].messages[0].content[0].text;
    expect(text).toContain("#bf605b");
    expect(text).toContain("Canela");
    expect(text).toContain("highlight blocks");
  });

  it("forbids restaging the scene or rewriting their words", async () => {
    ok({ scope: "surgical", instruction: "x" });
    await run();
    const text = generateObjectWithFallback.mock.calls[0][1].messages[0].content[0].text;
    expect(text).toMatch(/Never restage the scene/);
    expect(text).toMatch(/Never rewrite their words/);
  });
});
