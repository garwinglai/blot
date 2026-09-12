/**
 * The two gates that stop Blot generating an ad the owner never had a say in.
 *
 * The creative question — do you have a reference, an angle to test, words that
 * must appear, or shall I decide — lived only in the PROMPT. Dogfooding showed it
 * skipped every single time: `generate_ad` is directly callable, so generating is
 * the shorter path and the model took it. "Generate an ad for X" went straight to
 * an image, with no angle conversation and no chance to hand over a reference the
 * owner already had.
 *
 * Both guards ask for a VERBATIM QUOTE rather than a boolean or an enum on
 * purpose. A checkbox gets ticked to get past it; a quote has to come from a real
 * reply, and a fabricated one is visible to the owner reading it back.
 *
 *   owner_said       the ANGLE — what this ad argues
 *   text_owner_said  the WORDS — the line set on the image and the button label
 *
 * ⚠️ TWO GATES, ONE QUESTION. They are answerable by the SAME reply, because the
 * first gate's script tells Blot to put the angles and the words in one message.
 * That is the whole reason a second gate is affordable at all: the prompt-approval
 * step deleted on 2026-09-08 died because angle → photo → approve a description was
 * three turns for one picture.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

const generateAdImage = vi.fn();
const claimBatchRow = vi.fn(() => null);
vi.mock("../generateAdImage", () => ({ generateAdImage: (...a) => generateAdImage(...a) }));
vi.mock("../imageProgress", () => ({
  clearImageProgress: () => {},
  claimBatchRow: (...a) => claimBatchRow(...a),
}));

const { createGenerateAdTool } = await import("../generateAd");

// The angle is settled by default so each block tests one gate at a time.
const run = (args) =>
  createGenerateAdTool({}).execute({
    product_ids: ["p1"],
    angle: { label: "Time saved" },
    text_owner_said: "those words work",
    ...args,
  });

beforeEach(() => {
  generateAdImage.mockReset().mockResolvedValue({ ok: true, entry: { id: "img_1" } });
  claimBatchRow.mockReset().mockReturnValue(null);
});

describe("the angle gate", () => {
  it("refuses to generate before the owner has been asked", async () => {
    const out = JSON.parse(await run({}));
    expect(out.error).toBe("needs_owner_input");
    expect(generateAdImage).not.toHaveBeenCalled();
  });

  it("spends nothing when it refuses", async () => {
    await run({});
    // No generateAdImage call means no Fal call and no credit reservation.
    expect(generateAdImage).not.toHaveBeenCalled();
  });

  it("tells Blot exactly which four things to ask, in one message", async () => {
    const out = JSON.parse(await run({}));
    expect(out.do_this_next).toMatch(/reference/i);
    expect(out.do_this_next).toMatch(/angle/i);
    expect(out.do_this_next).toMatch(/promo|price|guarantee|specific words/i);
    expect(out.do_this_next).toMatch(/make the call|just make it/i);
    expect(out.do_this_next).toMatch(/ONE short message/i);
  });

  it("tells Blot to recommend rather than send a bare question", async () => {
    const out = JSON.parse(await run({}));
    expect(out.do_this_next).toMatch(/something to react to/i);
  });

  // ⚠️ THIS IS WHAT KEEPS THE WORDS GATE FROM COSTING A TURN. The angles and the
  // words go out together, so the owner's one reply answers both. Drop this from the
  // script and the second gate starts firing on its own round of questions.
  it("scripts the words alongside the angles, so one reply settles both gates", async () => {
    const out = JSON.parse(await run({}));
    expect(out.do_this_next).toMatch(/quote the exact line/i);
    expect(out.do_this_next).toMatch(/button label/i);
    expect(out.do_this_next).toMatch(/text_owner_said/);
    expect(out.do_this_next).toMatch(/no words at all/i);
  });

  // The batch checklist is the one thing here the tool cannot work out for itself:
  // the ordinal is server-side, but only the model knows how many it is about to make.
  it("says how to number a run of several ads", async () => {
    const out = JSON.parse(await run({}));
    expect(out.do_this_next).toMatch(/batch_total/);
    expect(out.do_this_next).toMatch(/one call to this tool PER AD/i);
  });

  // ⚠️ THE WHOLE POINT OF ONE GATE. The prompt-approval step was removed on
  // 2026-09-08 because two gates read as an interrogation: pick an angle, then
  // hand over a photo, then approve a description, for one picture. If this ever
  // starts telling the model to come back with more questions, that is back.
  it("asks ONCE and then generates, rather than opening a second round", async () => {
    const out = JSON.parse(await run({}));
    expect(out.do_this_next).toMatch(/ONE short message/);
    expect(out.do_this_next).toMatch(/do not ask a second round/i);
  });

  // ⚠️ Blot asked "do you have an on-court photo of the skirt, or should I generate
  // one from the product image?" for a catalog product whose photo it was already
  // holding. Dogfooded 2026-09-08. Asking for what you already have reads as not
  // being able to see it.
  it("forbids asking for a product photo it already has", async () => {
    const out = JSON.parse(await run({}));
    expect(out.do_this_next).toMatch(/NEVER ask them for a photo of the product/);
    expect(out.do_this_next).toMatch(/already\s+on file/i);
  });

  it("treats an empty or whitespace quote as not asked", async () => {
    expect(JSON.parse(await run({ owner_said: "" })).error).toBe("needs_owner_input");
    expect(JSON.parse(await run({ owner_said: "   " })).error).toBe("needs_owner_input");
    expect(generateAdImage).not.toHaveBeenCalled();
  });
});

/**
 * The WORDS gate. The angle decides what the ad argues; this decides what it says.
 * The line on the image is the one part of an ad a reader in a feed actually reads,
 * so generating before the owner has seen it hands them a picture whose loudest
 * element they never approved.
 */
describe("the words gate", () => {
  const angleSettled = (args) =>
    createGenerateAdTool({}).execute({
      product_ids: ["p1"],
      angle: { label: "Time saved" },
      owner_said: "let's do the time-saving angle",
      ...args,
    });

  it("refuses to render before the owner has settled the words", async () => {
    const out = JSON.parse(await angleSettled({ text_owner_said: undefined }));
    expect(out.error).toBe("needs_words_settled");
    expect(generateAdImage).not.toHaveBeenCalled();
  });

  it("treats an empty or whitespace quote as not asked", async () => {
    expect(JSON.parse(await angleSettled({ text_owner_said: "" })).error).toBe("needs_words_settled");
    expect(JSON.parse(await angleSettled({ text_owner_said: "  " })).error).toBe("needs_words_settled");
    expect(generateAdImage).not.toHaveBeenCalled();
  });

  it("tells Blot to quote the exact line and button label, not describe them", async () => {
    const out = JSON.parse(await angleSettled({ text_owner_said: undefined }));
    expect(out.do_this_next).toMatch(/quote the exact line/i);
    expect(out.do_this_next).toMatch(/button label/i);
  });

  it("offers all three answers, wordless included", async () => {
    const out = JSON.parse(await angleSettled({ text_owner_said: undefined }));
    expect(out.do_this_next).toMatch(/words of their own/i);
    expect(out.do_this_next).toMatch(/wordless/i);
    // A wordless ad has to be renderable, so the model is told what to leave off.
    expect(out.do_this_next).toMatch(/leave\s+overlay_text, reassurance and callouts off/i);
  });

  // ⚠️ THE REASON A SECOND GATE IS AFFORDABLE. If this ever starts asking for its own
  // round of questions, the angle → words → picture flow becomes the interrogation the
  // prompt-approval step was deleted for on 2026-09-08.
  it("asks in ONE message and takes any yes", async () => {
    const out = JSON.parse(await angleSettled({ text_owner_said: undefined }));
    expect(out.do_this_next).toMatch(/ONE short message/);
    expect(out.do_this_next).toMatch(/do not ask again/i);
  });

  it("spends nothing when it refuses", async () => {
    await angleSettled({ text_owner_said: undefined });
    expect(generateAdImage).not.toHaveBeenCalled();
  });
});

describe("once the owner has answered", () => {
  it("generates", async () => {
    const out = JSON.parse(await run({ owner_said: "no I don't have anything, just make it" }));
    expect(out.generated_images).toHaveLength(1);
    expect(generateAdImage).toHaveBeenCalledTimes(1);
  });

  it("accepts 'just make it' as a real answer", async () => {
    // Deferring to Blot is a legitimate reply, not a reason to keep asking.
    const out = JSON.parse(await run({ owner_said: "just make it" }));
    expect(out.generated_images).toHaveLength(1);
  });

  // The same reply settles both gates — that is what keeps this to one question.
  it("takes one reply as the answer to both gates", async () => {
    const out = JSON.parse(
      await run({ owner_said: "generate all five", text_owner_said: "generate all five" }),
    );
    expect(out.generated_images).toHaveLength(1);
  });

  it("renders a wordless ad when that is what they asked for", async () => {
    const out = JSON.parse(
      await run({ owner_said: "just make it", text_owner_said: "no text, just the product" }),
    );
    expect(out.generated_images).toHaveLength(1);
    const args = generateAdImage.mock.calls[0][1];
    expect(args.overlayText).toBeUndefined();
    expect(args.reassurance).toBeUndefined();
  });

  it("still needs to know what the ad is of", async () => {
    const out = JSON.parse(
      await createGenerateAdTool({}).execute({ angle: { label: "x" }, owner_said: "go ahead" }),
    );
    expect(out.error).toMatch(/what the ad is of/i);
    expect(generateAdImage).not.toHaveBeenCalled();
  });
});

/**
 * "Generate all five" is five calls to this tool. The row is claimed BEFORE the slow
 * call so the owner sees the whole set on the board at once, and the render is told to
 * skip its own checklist so it doesn't replace the shared one.
 */
describe("a run of several ads", () => {
  const row = () => ({ start: vi.fn(), done: vi.fn(), fail: vi.fn() });

  it("claims a row for the batch and tells the render to stay off the checklist", async () => {
    const r = row();
    claimBatchRow.mockReturnValue(r);
    await run({ owner_said: "generate all five", batch_total: 5 });
    expect(claimBatchRow).toHaveBeenCalledWith(expect.anything(), 5);
    expect(r.start).toHaveBeenCalledOnce();
    expect(r.done).toHaveBeenCalledOnce();
    expect(generateAdImage.mock.calls[0][1].inBatch).toBe(true);
  });

  it("keeps its own checklist for a single ad", async () => {
    await run({ owner_said: "just make it" });
    expect(generateAdImage.mock.calls[0][1].inBatch).toBe(false);
  });

  // ⚠️ ONE AD'S FAILURE IS NOT THE BATCH'S — the row says so and the others carry on.
  it("marks the row failed rather than done when the render fails", async () => {
    const r = row();
    claimBatchRow.mockReturnValue(r);
    generateAdImage.mockResolvedValue({ ok: false, error: "Couldn't design that ad image." });
    await run({ owner_said: "generate all five", batch_total: 5 });
    expect(r.fail).toHaveBeenCalledOnce();
    expect(r.done).not.toHaveBeenCalled();
  });

  // ⚠️ A THROW USED TO TAKE THE WHOLE CHECKLIST WITH IT. clearImageProgress drops every
  // row, so one ad blowing up in a run of five would erase the four still rendering.
  it("fails only its own row when the generation throws", async () => {
    const r = row();
    claimBatchRow.mockReturnValue(r);
    generateAdImage.mockRejectedValue(new Error("fal exploded"));
    const out = JSON.parse(await run({ owner_said: "generate all five", batch_total: 5 }));
    expect(out.error).toMatch(/Couldn't generate that ad/);
    expect(r.fail).toHaveBeenCalledOnce();
  });
});

/**
 * ⚠️ THE SHAPE IS NOT THE PRODUCT PHOTO'S TO DECIDE. This path passed no ratio at
 * all, so the image model followed whatever the source photo happened to be and chat
 * ads came back at 3:2, 1104x960, anything — and Meta crops a still that isn't square
 * or portrait on the way into the feed, eating the layout that was just composed.
 */
describe("the frame is square or portrait, never anything else", () => {
  // ⚠️ THE DEFAULT MOVED FROM 1:1 TO 4:5. Square was chosen as the "safe universal",
  // but the campaign build only ever produced that one crop (the reframe is an
  // on-demand route no build path calls), so a square shipped into placements that
  // wanted portrait. 4:5 is the largest still footprint Meta gives in the feed and
  // crops down to square far better than a square stretches up.
  it("renders portrait when nothing was asked for", async () => {
    await run({ owner_said: "just make it" });
    expect(generateAdImage.mock.calls[0][1].aspectRatio).toBe("4:5");
  });

  it("still renders square when the owner asks for it", async () => {
    await run({ owner_said: "make it square", aspect_ratio: "1:1" });
    expect(generateAdImage.mock.calls[0][1].aspectRatio).toBe("1:1");
  });

  it("renders portrait when the owner wanted the taller frame", async () => {
    await run({ owner_said: "make it portrait", aspect_ratio: "4:5" });
    expect(generateAdImage.mock.calls[0][1].aspectRatio).toBe("4:5");
  });

  it("falls back to the default rather than passing a shape Meta would crop", async () => {
    // The enum rejects it upstream; this is the belt to that braces, because a bad
    // ratio reaching the model is a silently wrong picture rather than an error.
    await run({ owner_said: "go", aspect_ratio: "16:9" });
    expect(generateAdImage.mock.calls[0][1].aspectRatio).toBe("4:5");
  });
});

describe("the ask shows the user HOW to hand something over", () => {
  it("names the # picker, formatted as a tappable chip", async () => {
    // Asking "do you have a reference?" without showing the key is a question
    // most people cannot act on — so they answer no, and Blot generates
    // something they never had a say in. Same treatment the `@` picker gets.
    const out = JSON.parse(await run({}));
    expect(out.do_this_next).toContain("`#`");
    expect(out.do_this_next).toMatch(/own line/i);
    expect(out.do_this_next).toMatch(/drop one into the\s+chat/i);
    // It is a reference AD, never "an image" — that conflation is what made Blot
    // ask for the product photo it was already holding.
    expect(out.do_this_next).toMatch(/reference ad/i);
  });
});
