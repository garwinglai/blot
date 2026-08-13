/**
 * The gate that stops Blot generating an ad the owner never had a say in.
 *
 * The creative question — do you have a reference, an angle to test, words that
 * must appear, or shall I decide — lived only in the PROMPT. Dogfooding showed it
 * skipped every single time: `generate_ad` is directly callable, so generating is
 * the shorter path and the model took it. "Generate an ad for X" went straight to
 * an image, with no angle conversation and no chance to hand over a reference the
 * owner already had.
 *
 * The guard asks for a VERBATIM QUOTE rather than a boolean or an enum on
 * purpose. A checkbox gets ticked to get past it; a quote has to come from a real
 * reply, and a fabricated one is visible to the owner reading it back.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

const generateAdImage = vi.fn();
vi.mock("../generateAdImage", () => ({ generateAdImage: (...a) => generateAdImage(...a) }));
vi.mock("../imageProgress", () => ({ clearImageProgress: () => {} }));

const { createGenerateAdTool } = await import("../generateAd");
const { CHAT_DRAFTS_KEY } = await import("@/lib/ads/creative/chatPromptDrafts");

const run = (args) =>
  createGenerateAdTool({}).execute({
    product_ids: ["p1"],
    angle: { label: "Time saved" },
    ...args,
  });

beforeEach(() => {
  generateAdImage.mockReset().mockResolvedValue({ ok: true, entry: { id: "img_1" } });
});

describe("the gate", () => {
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
    expect(out.do_this_next).toMatch(/never send a bare question/i);
  });

  it("treats an empty or whitespace quote as not asked", async () => {
    expect(JSON.parse(await run({ owner_said: "" })).error).toBe("needs_owner_input");
    expect(JSON.parse(await run({ owner_said: "   " })).error).toBe("needs_owner_input");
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

  it("still needs to know what the ad is of", async () => {
    const out = JSON.parse(
      await createGenerateAdTool({}).execute({ angle: { label: "x" }, owner_said: "go ahead" }),
    );
    expect(out.error).toMatch(/what the ad is of/i);
    expect(generateAdImage).not.toHaveBeenCalled();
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
    expect(out.do_this_next).toMatch(/drop an image into the chat/i);
  });
});

/**
 * ⚠️ THE GATES MUST BE ABLE TO SEE A PENDING DRAFT.
 *
 * generateAdImage answers a plain call made while a draft is pending by handing
 * that draft back with its id and telling the model to call again with it. That
 * recovery is the entire point of the re-draft guard — and it sat behind these
 * two gates, both keyed on `!draft_id` alone. So the one mistake it exists to
 * absorb, a model that forgets the id, was the one that could never reach it.
 *
 * Dogfooded 2026-08-13 on a productless SaaS account: "Generate an ad for Blot"
 * → drafted and described → "Generate it." → described again → "Yes, go ahead."
 * → "I don't have a product photo to anchor the ad to." Three approvals, no
 * picture, and a refusal asking for a photo that account will never have.
 */
describe("a draft already pending on the conversation", () => {
  const withDrafts = (drafts) => ({
    conversationId: "c1",
    conversation: { metadata: { [CHAT_DRAFTS_KEY]: { drafts } } },
  });
  // Pending = written, not yet rendered, not superseded.
  const PENDING = [{ id: "d1", prompt: "a shot on a desk", summary: "a shot" }];

  const runWith = (ctx, args) =>
    createGenerateAdTool(ctx).execute({ angle: { label: "Time saved" }, ...args });

  it("falls through to the handback instead of asking what the ad is of", async () => {
    const out = JSON.parse(await runWith(withDrafts(PENDING), {}));
    expect(out.error).toBeUndefined();
    expect(generateAdImage).toHaveBeenCalled();
  });

  it("does not re-ask the creative question the draft already answered", async () => {
    const out = JSON.parse(await runWith(withDrafts(PENDING), {}));
    expect(out.error).not.toBe("needs_owner_input");
  });

  // The gates are load-bearing when there is nothing pending — that is the case
  // they were written for, and it must stay exactly as strict.
  it("still refuses a first call with no product and no draft", async () => {
    const out = JSON.parse(await runWith({ conversationId: "c1", conversation: { metadata: {} } }, {}));
    expect(out.error).toMatch(/what the ad is of/i);
    expect(generateAdImage).not.toHaveBeenCalled();
  });

  it("still demands the owner's words when a product is named but nothing is pending", async () => {
    const out = JSON.parse(await runWith(
      { conversationId: "c1", conversation: { metadata: {} } },
      { product_ids: ["p1"] },
    ));
    expect(out.error).toBe("needs_owner_input");
    expect(generateAdImage).not.toHaveBeenCalled();
  });

  // An already-rendered draft is spent. Only a PENDING one stands in for the id.
  it("treats a rendered draft as spent, not as a pending one", async () => {
    const rendered = [{
      id: "d1", prompt: "a shot on a desk", summary: "a shot",
      rendered_at: "2026-08-13T00:00:00.000Z",
    }];
    const out = JSON.parse(await runWith(withDrafts(rendered), {}));
    expect(out.error).toMatch(/what the ad is of/i);
    expect(generateAdImage).not.toHaveBeenCalled();
  });
});
