/**
 * The spine, and the gate that lives in it.
 *
 * Issue #8: every ad image used to be rendered from a prompt no human had read.
 * The fix is not a check that seven callers must remember — it is that
 * renderCreative CANNOT run without an approved prompt. These tests pin that,
 * plus the t2i/i2i dispatch and the two destinations, because seven call sites now
 * depend on this one function behaving exactly as they each used to.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

const editImage = vi.fn(async () => ({ ok: true, url: "https://cdn/out.png", width: 1024, height: 1024 }));
const generateImage = vi.fn(async () => ({ ok: true, url: "https://cdn/t2i.png", width: 1024, height: 1024 }));
vi.mock("@/services/fal", () => ({
  editImage: (...a) => editImage(...a),
  generateImage: (...a) => generateImage(...a),
}));

const emitGeneratedImage = vi.fn(async () => ({ id: "asset-1", url: "https://cdn/saved.png" }));
vi.mock("@/lib/ai/agents/blot/imageTools/emitGeneratedImage", () => ({
  emitGeneratedImage: (...a) => emitGeneratedImage(...a),
}));

const progressHandle = { advance: vi.fn(), finish: vi.fn(), clear: vi.fn() };
const startImageProgress = vi.fn(() => progressHandle);
const clearImageProgress = vi.fn();
vi.mock("@/lib/ai/agents/blot/imageTools/imageProgress", () => ({
  startImageProgress: (...a) => startImageProgress(...a),
  clearImageProgress: (...a) => clearImageProgress(...a),
  SAVE_IMAGE_STEP: "Saving your image",
}));

vi.mock("@/lib/billing/credits", () => ({ meterFor: vi.fn(() => "METER") }));

const {
  renderCreative,
  assertApprovedPrompt,
  MissingApprovedPromptError,
  BRAND_BEARING_INTENTS,
} = await import("../renderCreative");

const ctx = { supabase: {}, userId: "u1", conversationId: "c1" };

beforeEach(() => {
  vi.clearAllMocks();
  editImage.mockResolvedValue({ ok: true, url: "https://cdn/out.png", width: 1024, height: 1024 });
  generateImage.mockResolvedValue({ ok: true, url: "https://cdn/t2i.png", width: 1024, height: 1024 });
  emitGeneratedImage.mockResolvedValue({ id: "asset-1", url: "https://cdn/saved.png" });
});

describe("the approval gate", () => {
  it.each([
    ["undefined", undefined],
    ["null", null],
    ["empty string", ""],
    ["whitespace only", "   \n\t "],
    ["a number", 42],
    ["an object", { prompt: "x" }],
  ])("throws on %s rather than rendering", async (_label, bad) => {
    await expect(
      renderCreative({ intent: "ad", approvedPrompt: bad, ctx }),
    ).rejects.toThrow(MissingApprovedPromptError);
    // The point of the gate: no credit is spent and no model is called.
    expect(editImage).not.toHaveBeenCalled();
    expect(generateImage).not.toHaveBeenCalled();
  });

  it("fires BEFORE any progress checklist appears", async () => {
    await expect(
      renderCreative({
        intent: "ad",
        approvedPrompt: "",
        ctx,
        progressLabels: ["Designing", "Saving"],
      }),
    ).rejects.toThrow(MissingApprovedPromptError);
    // A caller that forgot the prompt gets a loud error, not a spinner.
    expect(startImageProgress).not.toHaveBeenCalled();
  });

  it("names the intent in the error so the offending call site is findable", async () => {
    await expect(
      renderCreative({ intent: "replicate", approvedPrompt: null, ctx }),
    ).rejects.toThrow(/replicate/);
  });

  it("does not swallow the gate error into a friendly result", async () => {
    // Returning { ok: false, error: "Couldn't render" } here would read as "the
    // image service is down" and hide that an UNAPPROVED creative was attempted.
    const call = renderCreative({
      intent: "ad",
      approvedPrompt: "  ",
      ctx,
      errorCopy: { error: "Couldn't design that ad image." },
    });
    await expect(call).rejects.toThrow(MissingApprovedPromptError);
  });

  it("trims the approved prompt before sending it", async () => {
    await renderCreative({ intent: "ad", approvedPrompt: "  a real scene  ", imageUrls: ["https://p.png"], ctx });
    expect(editImage.mock.calls[0][0].instruction).toBe("a real scene");
  });

  it("exposes assertApprovedPrompt so callers can gate without a Fal call", () => {
    expect(assertApprovedPrompt("ok", "ad")).toBe("ok");
    expect(() => assertApprovedPrompt("", "ad")).toThrow(MissingApprovedPromptError);
  });
});

describe("t2i vs i2i dispatch", () => {
  it("uses editImage when references are supplied", async () => {
    await renderCreative({ intent: "scene", approvedPrompt: "p", imageUrls: ["https://a.png"], ctx });
    expect(editImage).toHaveBeenCalledTimes(1);
    expect(generateImage).not.toHaveBeenCalled();
  });

  it("uses generateImage when there are none", async () => {
    await renderCreative({ intent: "scene", approvedPrompt: "p", imageUrls: [], ctx });
    expect(generateImage).toHaveBeenCalledTimes(1);
    expect(editImage).not.toHaveBeenCalled();
  });

  it("treats an array of falsy references as no references", async () => {
    await renderCreative({ intent: "scene", approvedPrompt: "p", imageUrls: [null, undefined, ""], ctx });
    expect(generateImage).toHaveBeenCalledTimes(1);
  });

  it("accepts a bare string as one reference", async () => {
    await renderCreative({ intent: "edit", approvedPrompt: "p", imageUrls: "https://one.png", ctx });
    expect(editImage.mock.calls[0][0].imageUrls).toEqual(["https://one.png"]);
  });

  it("preserves reference ORDER — the instructions refer to images by position", async () => {
    await renderCreative({
      intent: "replicate",
      approvedPrompt: "p",
      imageUrls: ["https://ref.png", "https://product.png", "https://logo.png"],
      ctx,
    });
    expect(editImage.mock.calls[0][0].imageUrls).toEqual([
      "https://ref.png", "https://product.png", "https://logo.png",
    ]);
  });
});

describe("pass-through of hard capabilities", () => {
  it("omits needsText and aspectRatio when not given, so the model follows the source", async () => {
    await renderCreative({ intent: "replicate", approvedPrompt: "p", imageUrls: ["https://a.png"], ctx });
    const call = editImage.mock.calls[0][0];
    expect("needsText" in call).toBe(false);
    expect("aspectRatio" in call).toBe(false);
  });

  it("forwards needsText false explicitly (it is a capability, not a preference)", async () => {
    await renderCreative({ intent: "ad", approvedPrompt: "p", imageUrls: ["https://a.png"], needsText: false, ctx });
    expect(editImage.mock.calls[0][0].needsText).toBe(false);
  });

  it("forwards aspectRatio, timeout, retries and model", async () => {
    await renderCreative({
      intent: "scene", approvedPrompt: "p", imageUrls: ["https://a.png"],
      aspectRatio: "4:5", timeoutMs: 120000, maxRetries: 1, model: "nanobanana", ctx,
    });
    const call = editImage.mock.calls[0][0];
    expect(call.aspectRatio).toBe("4:5");
    expect(call.timeoutMs).toBe(120000);
    expect(call.maxRetries).toBe(1);
    expect(call.model).toBe("nanobanana");
  });

  it("meters every render", async () => {
    await renderCreative({ intent: "ad", approvedPrompt: "p", imageUrls: [], ctx });
    expect(generateImage.mock.calls[0][0].meter).toBe("METER");
  });
});

describe("the raw destination (campaign build)", () => {
  it("returns the fal result untouched and never emits a card", async () => {
    const out = await renderCreative({ intent: "scene", approvedPrompt: "p", imageUrls: ["https://a.png"], ctx });
    expect(out).toEqual({ ok: true, url: "https://cdn/out.png", width: 1024, height: 1024 });
    expect(emitGeneratedImage).not.toHaveBeenCalled();
  });

  it("is the default when no destination is given", async () => {
    await renderCreative({ intent: "scene", approvedPrompt: "p", imageUrls: [], ctx });
    expect(emitGeneratedImage).not.toHaveBeenCalled();
  });
});

describe("the chat destination", () => {
  const chat = (over = {}) =>
    renderCreative({
      intent: "edit",
      approvedPrompt: "the assembled instruction",
      imageUrls: ["https://src.png"],
      ctx,
      progressLabels: ["Making your edit", "Saving your image"],
      destination: {
        kind: "chat",
        derivationType: "edited",
        prompt: "remove the price tag",
        sourceImageUrl: "https://src.png",
        ...over,
      },
    });

  it("persists, emits, and returns the entry", async () => {
    const out = await chat();
    expect(out.ok).toBe(true);
    expect(out.entry).toEqual({ id: "asset-1", url: "https://cdn/saved.png" });
    expect(emitGeneratedImage).toHaveBeenCalledTimes(1);
  });

  it("records the EXACT text the model got as generationPrompt by default", async () => {
    // Without this a bad creative can only be diagnosed by guessing from the image.
    await chat();
    const call = emitGeneratedImage.mock.calls[0][0];
    expect(call.generationPrompt).toBe("the assembled instruction");
    expect(call.prompt).toBe("remove the price tag");
  });

  it("lets a caller override generationPrompt", async () => {
    await chat({ generationPrompt: "explicit override" });
    expect(emitGeneratedImage.mock.calls[0][0].generationPrompt).toBe("explicit override");
  });

  it("carries the rendered dimensions onto the asset", async () => {
    await chat();
    const call = emitGeneratedImage.mock.calls[0][0];
    expect(call.width).toBe(1024);
    expect(call.height).toBe(1024);
  });

  /**
   * ⚠️ IT USED TO STEP ONTO A SECOND ROW HERE, reading "Saving your image" — a row
   * that named an action the product deliberately does not take (emitGeneratedImage
   * writes nothing to the assets library; the card's Save to library does) and that
   * finished in about a second. Row and advance retired together, so the render's own
   * row now stays active until the entry exists.
   */
  it("runs one row, start -> finish, and never advances off it", async () => {
    await chat();
    expect(startImageProgress).toHaveBeenCalledTimes(1);
    expect(progressHandle.advance).not.toHaveBeenCalled();
    expect(progressHandle.finish).toHaveBeenCalledTimes(1);
  });
});

describe("failure handling", () => {
  it("prefers the model's own error over the per-intent fallback", async () => {
    editImage.mockResolvedValue({ ok: false, error: "Model refused the prompt.", suggestion: "Reword it." });
    const out = await renderCreative({
      intent: "ad", approvedPrompt: "p", imageUrls: ["https://a.png"], ctx,
      errorCopy: { error: "Couldn't design that ad image." },
    });
    expect(out).toEqual({ ok: false, error: "Model refused the prompt.", suggestion: "Reword it." });
  });

  it("falls back to the per-intent copy when the model gives none", async () => {
    editImage.mockResolvedValue({ ok: false });
    const out = await renderCreative({
      intent: "replicate", approvedPrompt: "p", imageUrls: ["https://a.png"], ctx,
      errorCopy: { error: "Couldn't replicate that ad.", suggestion: "Try again." },
    });
    expect(out.error).toBe("Couldn't replicate that ad.");
    expect(out.suggestion).toBe("Try again.");
  });

  it("drops the checklist on failure so no half-spun row sits next to the error", async () => {
    editImage.mockResolvedValue({ ok: false, error: "boom" });
    await renderCreative({
      intent: "ad", approvedPrompt: "p", imageUrls: ["https://a.png"], ctx,
      progressLabels: ["Designing", "Saving"],
    });
    expect(progressHandle.clear).toHaveBeenCalledTimes(1);
    expect(progressHandle.finish).not.toHaveBeenCalled();
  });

  it("converts a thrown Fal error into a result and clears progress", async () => {
    editImage.mockRejectedValue(new Error("socket hang up"));
    const out = await renderCreative({
      intent: "ad", approvedPrompt: "p", imageUrls: ["https://a.png"], ctx,
      progressLabels: ["Designing"],
      errorCopy: { error: "Couldn't design that ad image." },
    });
    expect(out.ok).toBe(false);
    expect(out.error).toBe("Couldn't design that ad image.");
    expect(out.suggestion).toBe("socket hang up");
    expect(clearImageProgress).toHaveBeenCalled();
  });

  it("converts a thrown persist error into a result rather than a crash", async () => {
    emitGeneratedImage.mockRejectedValue(new Error("Couldn't store the rendered image."));
    const out = await renderCreative({
      intent: "edit", approvedPrompt: "p", imageUrls: ["https://a.png"], ctx,
      destination: { kind: "chat", derivationType: "edited" },
      errorCopy: { error: "Couldn't edit that image." },
    });
    expect(out.ok).toBe(false);
    expect(out.suggestion).toBe("Couldn't store the rendered image.");
  });
});

describe("brand-bearing intents", () => {
  it("covers the intents whose output carries the advertiser's identity", () => {
    // Drives the logo policy: an edit is a surgical change to the user's own
    // pixels and a compose places their subject in their background, so neither
    // is the place to introduce a mark.
    expect([...BRAND_BEARING_INTENTS].sort()).toEqual(["ad", "replicate", "scene"]);
  });
});
