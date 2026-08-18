/**
 * An approved picture that was never made outranks an edit.
 *
 * Live 2026-08-18: the owner attached a NEW reference (a black leather jacket), Blot
 * drafted a shot for it and described it, and the owner replied "generate - keep it
 * exactly the same, just new pose". That landed here, on the url of the PREVIOUS
 * generated image. The jacket draft was never rendered. The owner watched their new
 * reference be ignored and the old picture re-cooked with its text still on it.
 *
 * Nothing about the routing was unreasonable — "keep it exactly the same, just new pose"
 * reads like an edit. It is also one of the most natural ways there is to say yes to a
 * shot you have just been told about. generate_ad has carried a guard for that ambiguity
 * since 2026-08-13; this tool sat one door over with no idea drafts existed.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

const renderCreative = vi.fn();
vi.mock("@/lib/ads/creative/renderCreative", () => ({
  renderCreative: (...a) => renderCreative(...a),
}));
vi.mock("../imageProgress", () => ({ SAVE_IMAGE_STEP: "save" }));

const { createEditImageTool } = await import("../editImage");
const { CHAT_DRAFTS_KEY, draftId } = await import("@/lib/ads/creative/chatPromptDrafts");

const PROMPT = "A model in an oversized black leather jacket against a raw charcoal wall.";
const DRAFT_ID = draftId(PROMPT);

const ctxWith = (drafts) => ({
  conversationId: "c1",
  conversation: { metadata: { [CHAT_DRAFTS_KEY]: { drafts } } },
});
const pendingDraft = { id: DRAFT_ID, prompt: PROMPT, intent: "ad", rendered_at: null };

const run = (ctx, args = {}) =>
  createEditImageTool(ctx).execute({
    image_url: "https://the-previous-generated-image.png",
    instruction: "Change the model's pose to a relaxed crossed-arms stance",
    ...args,
  });

beforeEach(() => {
  renderCreative.mockReset().mockResolvedValue({ ok: true, entry: { id: "img_1" } });
});

describe("with a picture still awaiting approval", () => {
  it("edits nothing", async () => {
    await run(ctxWith([pendingDraft]));
    expect(renderCreative).not.toHaveBeenCalled();
  });

  it("hands back the draft's id, so the yes can land where it was meant to", async () => {
    const out = JSON.parse(await run(ctxWith([pendingDraft])));
    expect(out.draft_id).toBe(DRAFT_ID);
    expect(out.suggestion).toContain("generate_ad");
  });

  it("names the wording that caused this, so the model reads meaning over words", async () => {
    const out = JSON.parse(await run(ctxWith([pendingDraft])));
    expect(out.suggestion).toContain("keep it the same, just X");
  });

  it("still allows a genuinely different picture to be edited, said explicitly", async () => {
    await run(ctxWith([pendingDraft]), { despite_pending_draft: true });
    expect(renderCreative).toHaveBeenCalled();
  });
});

describe("with nothing pending", () => {
  it("edits normally", async () => {
    await run(ctxWith([]));
    expect(renderCreative).toHaveBeenCalled();
  });

  // A rendered draft is not awaiting anything — the owner already got that picture,
  // and an edit is the obvious next thing they want.
  it("is not blocked by a draft that has already been rendered", async () => {
    await run(ctxWith([{ ...pendingDraft, rendered_at: "2026-08-18T22:59:47.000Z" }]));
    expect(renderCreative).toHaveBeenCalled();
  });

  it("is not blocked outside a conversation, where there is nothing to gate", async () => {
    await run({});
    expect(renderCreative).toHaveBeenCalled();
  });
});
