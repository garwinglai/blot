import { describe, it, expect } from "vitest";
import { isModelUnavailable } from "../router";
import { CHAINS, MODELS } from "../modelRegistry";

describe("isModelUnavailable — a dead model must not kill the whole chain", () => {
  it("catches the exact error Google returned for a retired model", () => {
    // Verbatim from a live run: the router treated this as "not retryable",
    // threw on the FIRST chain entry, and never tried gemini-2.5-flash —
    // which works fine. Video review died on an otherwise healthy chain.
    const err = new Error(
      "This model models/gemini-2.5-pro is no longer available to new users. Please update your code to use a newer model for the latest features and improvements.",
    );
    expect(isModelUnavailable(err)).toBe(true);
  });

  it("catches a 404 on the error or its AI SDK wrapper", () => {
    expect(isModelUnavailable({ statusCode: 404, message: "nope" })).toBe(true);
    expect(isModelUnavailable({ lastError: { statusCode: 404 }, message: "wrapped" })).toBe(true);
  });

  it("catches the common retirement phrasings", () => {
    for (const m of [
      "model not found",
      "models/foo was not found",
      "this model is deprecated",
      "gemini-3-pro-preview is no longer available",
    ]) {
      expect(isModelUnavailable(new Error(m)), m).toBe(true);
    }
  });

  it("does NOT swallow ordinary failures that belong to the request", () => {
    // These should keep their existing behavior — a malformed request really
    // would fail identically on every model, so aborting fast is correct.
    for (const m of ["invalid json schema", "context length exceeded", "content policy violation"]) {
      expect(isModelUnavailable(new Error(m)), m).toBe(false);
    }
    expect(isModelUnavailable(null)).toBe(false);
    expect(isModelUnavailable({})).toBe(false);
  });
});

describe("every registered model has a price", () => {
  // A key missing from LLM_PRICES silently falls back to DEFAULT_LLM_PRICE
  // (claude-sonnet, $3/$15). For a cheap flash model that overcharges by up to
  // 10x, and nothing errors — the bill is just wrong. This bit before.
  it("has no unpriced model", async () => {
    const { LLM_PRICES } = await import("@/lib/billing/creditConfig");
    const unpriced = Object.keys(MODELS).filter((k) => !LLM_PRICES[k]);
    expect(unpriced).toEqual([]);
  });
});

describe("no retired model is reachable", () => {
  // The whole gemini-2.5 line shuts down 2026-10-16 and Google enforces early.
  it("keeps the 2.5 line out of MODELS and every chain", () => {
    expect(Object.keys(MODELS).filter((k) => k.startsWith("gemini-2.5"))).toEqual([]);
    const stale = Object.entries(CHAINS)
      .flatMap(([tier, chain]) => chain.filter((k) => k.startsWith("gemini-2.5")).map((k) => `${tier} → ${k}`));
    expect(stale).toEqual([]);
  });
});

describe("every model key in every chain resolves to a registered model", () => {
  // The router silently `continue`s past an unknown key, so a typo or an
  // unregistered model degrades quietly instead of failing loudly. Caught
  // adding "gemini-3.5-flash" to the video chain before registering it.
  it("has no dangling chain entries", () => {
    const dangling = [];
    for (const [tier, chain] of Object.entries(CHAINS)) {
      for (const key of chain) if (!MODELS[key]) dangling.push(`${tier} → ${key}`);
    }
    expect(dangling).toEqual([]);
  });
});
