/**
 * Reading an ad's own words back off the picture.
 *
 * This is the only place in the creative path that turns pixels into user copy,
 * so the contract is deliberately timid: anything short of a confident, complete
 * transcription returns null, which the card reads as "no keep option". A null
 * costs the user one extra decision. A confident wrong answer gets printed onto
 * the next version of their ad.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

const generateObjectWithFallback = vi.fn();
vi.mock("@/lib/ai", () => ({
  generateObjectWithFallback: (...args) => generateObjectWithFallback(...args),
}));

const { readAdImageText, adImageTextSchema } = await import("../readAdImageText");

const ok = (object) => generateObjectWithFallback.mockResolvedValue({ object });

beforeEach(() => generateObjectWithFallback.mockReset());

describe("readAdImageText", () => {
  it("returns the transcribed headline, callouts and the line low in the frame", async () => {
    ok({ has_text: true, text: "Pads that match your home", callouts: ["MACHINE WASHABLE"], reassurance: "Free returns" });
    expect(await readAdImageText("https://img")).toEqual({
      text: "Pads that match your home",
      callouts: ["MACHINE WASHABLE"],
      reassurance: "Free returns",
    });
  });

  it("returns null for an image with no ad copy on it", async () => {
    ok({ has_text: false });
    expect(await readAdImageText("https://img")).toBeNull();
  });

  it("returns null when it claims text but transcribes none", async () => {
    // A contradiction, not a result. Trusting has_text alone would hand the card
    // an empty string to quote back at the user.
    ok({ has_text: true, text: "   ", callouts: [], reassurance: "" });
    expect(await readAdImageText("https://img")).toBeNull();
  });

  it("returns null rather than throwing when the call fails", async () => {
    generateObjectWithFallback.mockRejectedValueOnce(new Error("rate limited"));
    expect(await readAdImageText("https://img")).toBeNull();
  });

  it("does not call the model at all without an image", async () => {
    expect(await readAdImageText(null)).toBeNull();
    expect(generateObjectWithFallback).not.toHaveBeenCalled();
  });

  it("transcribes at temperature 0 — this is copying, not writing", async () => {
    ok({ has_text: true, text: "50% OFF" });
    await readAdImageText("https://img");
    expect(generateObjectWithFallback.mock.calls[0][1].temperature).toBe(0);
  });

  it("sends the image to the model alongside the instruction", async () => {
    ok({ has_text: true, text: "50% OFF" });
    await readAdImageText("https://img");
    const content = generateObjectWithFallback.mock.calls[0][1].messages[0].content;
    expect(content.some((c) => c.type === "image" && c.image === "https://img")).toBe(true);
  });

  it("caps a runaway transcription at the schema bound", () => {
    const tooLong = adImageTextSchema.safeParse({ has_text: true, text: "x".repeat(200) });
    expect(tooLong.success).toBe(false);
  });

  it("tells the model to prefer no-answer over a guess", async () => {
    ok({ has_text: true, text: "x" });
    await readAdImageText("https://img");
    const prompt = generateObjectWithFallback.mock.calls[0][1].messages[0].content[0].text;
    expect(prompt).toMatch(/set has_text false rather than guessing/);
    // And must not transcribe the product's own packaging as ad copy.
    expect(prompt).toMatch(/packaging/);
  });
});
