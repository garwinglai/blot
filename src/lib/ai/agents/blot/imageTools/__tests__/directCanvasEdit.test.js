/**
 * The canvas editor's job is mostly to NOT wreck the image.
 *
 * Someone opens a finished ad with a small change in mind. So the deterministic
 * half of this is: a surgical edit gets the preserve lock, a styling edit
 * doesn't (locking it would fight the request), and the TERMS of an offer
 * survive either way. Blot writes the prompt, so it fixes "by" to "BUY" — a
 * typo on a live ad is worse than a silent correction. It does not get to turn
 * "buy 3 get 1 free" into "buy 1 get 1 free", which is a different deal, and
 * which nothing downstream would catch because the model is only ever checked
 * against its own transcription.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

const generateObjectWithFallback = vi.fn();
vi.mock("@/lib/ai", () => ({
  generateObjectWithFallback: (...args) => generateObjectWithFallback(...args),
}));

const { directCanvasEdit, canvasEditSchema, numbersRespected, markNote, referenceNote } = await import("../directCanvasEdit");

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

describe("layout edits", () => {
  // "make the notification box smaller" was read as surgical, got "same framing",
  // and the model obeyed the lock: three versions of one unchanged picture.
  it("do NOT get the preserve lock, whose 'same framing' forbids the resize", async () => {
    ok({ scope: "layout", instruction: "Shrink the notification panel to about two thirds of its height." });
    const out = await run("make the notification box smaller");
    expect(out.instruction).not.toContain("Change only what this instruction asks for");
    expect(out.scope).toBe("layout");
  });

  it("get a lock that demands a visible move and keeps every element's look", async () => {
    ok({ scope: "layout", instruction: "Inset the notification panel from every edge." });
    const out = await run("more margin around the box");
    expect(out.instruction).toMatch(/must visibly change/);
    expect(out.instruction).toMatch(/same words, styling, and proportions/);
  });

  it("is a scope the model can return", () => {
    expect(canvasEditSchema.shape.scope.options).toContain("layout");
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

describe("typos", () => {
  it("get fixed, because Blot writes the prompt and a typo on a live ad is worse", async () => {
    ok({ scope: "styling", instruction: 'A burst reading "BUY 1 GET 1 FREE".', text_to_render: "BUY 1 GET 1 FREE" });
    const out = await directCanvasEdit({ prompt: "add text by 1 get 1 free", imageUrl: "https://img" });
    expect(out.instruction).toContain("BUY 1 GET 1 FREE");
  });
});

describe("the terms of an offer", () => {
  it("REFUSES a direction that changed a number", async () => {
    // "buy 3 get 1 free" and "buy 1 get 1 free" are different offers. Null falls
    // back to the template, which passes their words through untouched: a correct
    // offer in plain type beats a beautiful wrong one.
    ok({ scope: "styling", instruction: 'A burst reading "BUY 1 GET 1 FREE".', text_to_render: "BUY 1 GET 1 FREE" });
    expect(await directCanvasEdit({ prompt: "add text by 3 get 1 free", imageUrl: "https://img" })).toBeNull();
  });

  it("allows text that renders only some of the numbers mentioned", async () => {
    // "make it 20% brighter" is an instruction, not copy — the 20 was never meant
    // for the image, so requiring every number to appear would be a false alarm.
    ok({ scope: "styling", instruction: 'A badge reading "50% OFF".', text_to_render: "50% OFF" });
    const out = await directCanvasEdit({ prompt: "add text 50% off and make it 20% brighter", imageUrl: "https://img" });
    expect(out).not.toBeNull();
  });

  it("catches a number invented out of nothing", async () => {
    ok({ scope: "styling", instruction: 'A badge reading "50% OFF".', text_to_render: "50% OFF" });
    expect(await directCanvasEdit({ prompt: "add a discount badge", imageUrl: "https://img" })).toBeNull();
  });

  it("leaves wordless edits alone — there is nothing to check", async () => {
    ok({ scope: "surgical", instruction: "Raise the exposure by a third of a stop." });
    expect(await directCanvasEdit({ prompt: "make it 20% brighter", imageUrl: "https://img" })).not.toBeNull();
  });
});

describe("the text that was decided on", () => {
  it("is re-appended when it did not survive into the instruction", async () => {
    ok({ scope: "styling", instruction: "Add a headline in the corner.", text_to_render: "BUY 1 GET 1 FREE" });
    const out = await directCanvasEdit({ prompt: "add text by 1 get 1 free", imageUrl: "https://img" });
    expect(out.instruction).toContain('must read exactly "BUY 1 GET 1 FREE"');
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

describe("numbersRespected", () => {
  it("passes text drawn in order from what they typed", () => {
    expect(numbersRespected("add text by 3 get 1 free", "BUY 3 GET 1 FREE")).toBe(true);
  });

  it("fails a changed number", () => {
    expect(numbersRespected("add text by 3 get 1 free", "BUY 1 GET 1 FREE")).toBe(false);
  });

  it("fails a number invented out of nothing", () => {
    expect(numbersRespected("add a discount badge", "50% OFF")).toBe(false);
  });

  it("only checks the numbers, not the words around them", () => {
    // Honest about the limit: this guards the TERMS of an offer against a
    // changed digit, which is the failure that ships a different deal. It does
    // not police word order, and pretending otherwise would claim a guarantee
    // the code does not give.
    expect(numbersRespected("buy 3 get 1 free", "GET 3 BUY 1")).toBe(true);
  });

  it("passes when the text carries no numbers at all", () => {
    expect(numbersRespected("add a headline", "NEVER SCRUB AGAIN")).toBe(true);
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

  it("forbids restaging the scene and touching an offer's numbers", async () => {
    ok({ scope: "surgical", instruction: "x" });
    await run();
    const text = generateObjectWithFallback.mock.calls[0][1].messages[0].content[0].text;
    expect(text).toMatch(/Never restage the scene/);
    expect(text).toMatch(/never touch the numbers in an offer/);
  });
});

describe("a brushed area", () => {
  const marked = (extra = {}) => directCanvasEdit({
    prompt: "remove this", imageUrl: "https://img", markedImageUrl: "https://marked",
    markedWhere: "the upper left of the picture", ...extra,
  });

  it("shows the model the marked copy second, right after the picture", async () => {
    ok({ scope: "surgical", instruction: "Remove the candle on the left." });
    await marked({ referenceImageUrl: "https://ref" });
    const images = generateObjectWithFallback.mock.calls[0][1].messages[0].content.filter((c) => c.type === "image").map((c) => c.image);
    expect(images).toEqual(["https://img", "https://marked", "https://ref"]);
  });

  it("asks it to name what is under the mark and where, and moves the reference to third", async () => {
    ok({ scope: "surgical", instruction: "x" });
    await marked({ referenceImageUrl: "https://ref" });
    const text = generateObjectWithFallback.mock.calls[0][1].messages[0].content[0].text;
    expect(text).toContain("[THEY MARKED AN AREA]");
    expect(text).toContain("the upper left of the picture");
    expect(text).toContain("The THIRD image is a reference");
  });

  it("leaves the prompt as it was when nothing is marked", async () => {
    ok({ scope: "surgical", instruction: "x" });
    await run();
    const text = generateObjectWithFallback.mock.calls[0][1].messages[0].content[0].text;
    expect(text).not.toContain("[THEY MARKED AN AREA]");
  });
});

describe("the notes the route appends", () => {
  it("tell the image model the pink is a pointer, never paint", () => {
    const note = markNote("the center of the picture");
    expect(note).toContain("never appears in the result");
    expect(note).toContain("which is the center of the picture");
  });

  it("name the reference by the slot it actually sits in", () => {
    expect(referenceNote("third")).toMatch(/^The third image is a REFERENCE/);
    expect(referenceNote()).toMatch(/^The second image is a REFERENCE/);
  });
});
