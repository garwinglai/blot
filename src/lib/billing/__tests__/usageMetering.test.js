import { describe, it, expect } from "vitest";
import { normalizeUsage, addUsage, hasUsage, estimateUsage, costFromProviderMetadata } from "../usage";
import {
  costUsdForLLM, creditsForLLM, LLM_PRICES, cacheWriteMultiplier, PROMPT_CACHE_TTL,
} from "../creditConfig";

// The shape @ai-sdk/anthropic v3 actually returns through AI SDK v6. `inputTokens`
// is the TOTAL — the provider maps it as input + cache_creation + cache_read.
const v6Usage = ({ input = 0, cacheRead = 0, cacheWrite = 0, output = 0 }) => ({
  inputTokens: input + cacheRead + cacheWrite,
  inputTokenDetails: { noCacheTokens: input, cacheReadTokens: cacheRead, cacheWriteTokens: cacheWrite },
  outputTokens: output,
  outputTokenDetails: { textTokens: output, reasoningTokens: undefined },
  totalTokens: input + cacheRead + cacheWrite + output,
});

describe("reading AI SDK v6 usage", () => {
  // The regression that motivated this module: call sites read `promptTokens` /
  // `completionTokens`, which v6 does not define. Reading them yields undefined,
  // which coerces to zero — so a real turn billed nothing and nothing threw.
  it("reads v6 field names, which the v4 names would have missed", () => {
    const usage = v6Usage({ input: 5000, cacheRead: 45000, output: 800 });
    expect(usage.promptTokens).toBeUndefined();
    expect(usage.completionTokens).toBeUndefined();

    const u = normalizeUsage(usage);
    expect(u.inputTokens).toBe(50000);
    expect(u.outputTokens).toBe(800);
    expect(u.measured).toBe(true);
  });

  it("still reads legacy v4 and internal shapes", () => {
    expect(normalizeUsage({ promptTokens: 100, completionTokens: 20 }).inputTokens).toBe(100);
    expect(normalizeUsage({ prompt: 100, completion: 20 }).outputTokens).toBe(20);
  });

  // v6 folds reasoning into outputTokens; v4 reported it separately. Adding it
  // unconditionally would double-bill thinking tokens on the v6 path.
  it("does not double-count reasoning tokens on v6 usage", () => {
    const u = normalizeUsage({
      inputTokens: 1000,
      outputTokens: 900, // already includes the 400 thinking tokens
      outputTokenDetails: { reasoningTokens: 400 },
      totalTokens: 1900,
    });
    expect(u.outputTokens).toBe(900);
  });

  it("treats a missing or malformed usage object as nothing to bill", () => {
    expect(hasUsage(normalizeUsage(null))).toBe(false);
    expect(hasUsage(normalizeUsage({}))).toBe(false);
    expect(normalizeUsage(undefined).totalTokens).toBe(0);
  });

  it("bills a retried turn for both streams", () => {
    const total = addUsage(v6Usage({ input: 1000, output: 100 }), v6Usage({ input: 800, output: 50 }));
    expect(total.inputTokens).toBe(1800);
    expect(total.outputTokens).toBe(150);
  });
});

describe("cache-aware pricing", () => {
  // Anthropic serves a cache read at ~10% of fresh input. Billing the whole
  // `inputTokens` total at the full input rate is the expensive mistake, because
  // on a long conversation most of the prompt is a cache hit every turn.
  it("charges cached input at the cache rate, not the full input rate", () => {
    const heavy = v6Usage({ input: 5000, cacheRead: 45000, output: 800 });
    const p = LLM_PRICES["claude-sonnet"];

    const expected =
      (5000 * p.input + 45000 * p.cacheRead + 800 * p.output) / 1_000_000;
    expect(costUsdForLLM("claude-sonnet", heavy)).toBeCloseTo(expected, 10);

    // What the old math charged: every input token at the fresh rate.
    const naive = (50000 * p.input + 800 * p.output) / 1_000_000;
    expect(naive / expected).toBeGreaterThan(3); // the overcharge this fixes
  });

  it("charges the write premium when a cache entry is created", () => {
    const p = LLM_PRICES["claude-sonnet"];
    const withWrite = costUsdForLLM("claude-sonnet", v6Usage({ input: 0, cacheWrite: 10000 }));
    // Priced at the premium for the TTL we actually request, not a fixed number:
    // we ask for 1h (2x input), where the 5m default would be 1.25x.
    expect(withWrite).toBeCloseTo((10000 * p.input * cacheWriteMultiplier()) / 1_000_000, 10);
    // A write costs MORE than fresh input, and far more than a read.
    expect(withWrite).toBeGreaterThan(costUsdForLLM("claude-sonnet", v6Usage({ input: 10000 })));
  });

  // The premium is a property of the TTL, and the provider never tells us which
  // TTL it charged — @ai-sdk/anthropic surfaces one undifferentiated
  // `cache_creation_input_tokens`. So the rate table has to know both, and an
  // unrecognised TTL has to guess the DEAR side: an overcharge is visible and
  // refundable, an undercharge is silent and permanent.
  it("prices the write premium per TTL, guessing high on an unknown one", () => {
    expect(cacheWriteMultiplier("5m")).toBe(1.25);
    expect(cacheWriteMultiplier("1h")).toBe(2);
    expect(cacheWriteMultiplier("nonsense")).toBe(2);
    expect(cacheWriteMultiplier()).toBe(cacheWriteMultiplier(PROMPT_CACHE_TTL));
  });

  // Models with no verified cached-input price must not silently get a discount.
  // GPT-5.2 has none in the table, but it does not need one: OpenRouter reports
  // the real dollar cost, which supersedes this math entirely.
  it("falls back to the full input rate when a model has no cache price", () => {
    expect(LLM_PRICES["gpt-5.2"].cacheRead).toBeUndefined();
    const cached = costUsdForLLM("gpt-5.2", v6Usage({ input: 0, cacheRead: 10000 }));
    const fresh = costUsdForLLM("gpt-5.2", v6Usage({ input: 10000 }));
    expect(cached).toBeCloseTo(fresh, 10);
  });

  // Gemini turns on implicit caching by default, so it reports cached tokens
  // whether or not we asked for a cache. Without a cacheRead price those tokens
  // billed at the full input rate — a real overcharge on every Gemini turn.
  it("gives every Gemini model the documented 90% cached-input discount", () => {
    for (const key of ["gemini-3.5-flash", "gemini-3.1-flash-lite"]) {
      const p = LLM_PRICES[key];
      expect(p.cacheRead, `${key} has no cacheRead price`).toBeGreaterThan(0);
      // Google documents cached input at 10% of standard input on 2.5+ models.
      expect(p.cacheRead / p.input, `${key} discount`).toBeCloseTo(0.1, 6);
    }
  });

  it("bills a cache-heavy Gemini turn far below the naive input rate", () => {
    const heavy = v6Usage({ input: 2000, cacheRead: 38000, output: 400 });
    const p = LLM_PRICES["gemini-3.5-flash"];
    const naive = (40000 * p.input + 400 * p.output) / 1_000_000;
    expect(costUsdForLLM("gemini-3.5-flash", heavy)).toBeLessThan(naive / 2);
  });

  // Usage with no cache activity has to price exactly as it did before, or this
  // change would silently move every non-Anthropic bill.
  it("leaves uncached turns priced exactly as before", () => {
    const p = LLM_PRICES["claude-opus"];
    const usage = v6Usage({ input: 20000, output: 900 });
    expect(costUsdForLLM("claude-opus", usage)).toBeCloseTo(
      (20000 * p.input + 900 * p.output) / 1_000_000, 10,
    );
    expect(creditsForLLM("claude-opus", usage)).toBeGreaterThan(0);
  });
});

// Every test above hands costUsdForLLM the RAW provider object, so every one of
// them passed while production overcharged ~4x. Production never does that: the
// usage is normalized on the way out of the stream, again inside debitLLM, and a
// third time inside costUsdForLLM. The bug lived entirely in the second pass, in
// the gap these tests did not cover.
describe("normalized usage survives the trip to the ledger", () => {
  // A representative Blot chat turn: 12 tool steps re-sending a ~15k-token
  // prefix, so the overwhelming majority of input is a cache read.
  const turn = v6Usage({ input: 3000, cacheRead: 110000, cacheWrite: 7000, output: 1500 });

  it("normalizes idempotently — the cache split survives a second pass", () => {
    const once = normalizeUsage(turn);
    const twice = normalizeUsage(once);
    expect(twice.cacheReadTokens).toBe(once.cacheReadTokens);
    expect(twice.cacheWriteTokens).toBe(once.cacheWriteTokens);
    expect(twice.inputTokens).toBe(once.inputTokens);
    expect(twice.outputTokens).toBe(once.outputTokens);
  });

  // The exact production chain: chatStreamUnified's addUsage → debitLLM's
  // normalizeUsage → creditsForLLM. Charging the raw object and charging the
  // round-tripped one must come out the same, or the ledger is not billing what
  // the provider reported.
  it("charges the same after the round trip as it does off the raw usage", () => {
    const billable = addUsage(turn, null);           // chatStreamUnified
    const u = normalizeUsage(billable);              // debitLLM
    const charged = creditsForLLM("claude-sonnet", {
      ...u,
      outputTokens: Math.max(u.outputTokens, u.totalTokens - u.inputTokens),
    });
    expect(charged).toBe(creditsForLLM("claude-sonnet", turn));
  });

  // The regression itself, stated as money. Dropping the split repriced 117k
  // cached tokens as fresh input on every single chat turn.
  it("does not reprice a cached prefix as fresh input", () => {
    const roundTripped = normalizeUsage(addUsage(turn, null));
    const asFreshInput = costUsdForLLM("claude-sonnet", {
      inputTokens: roundTripped.inputTokens,
      outputTokens: roundTripped.outputTokens,
    });
    expect(asFreshInput / costUsdForLLM("claude-sonnet", roundTripped)).toBeGreaterThan(3);
  });

  // `measured` is what a COGS audit uses to separate real numbers from guesses.
  // A turn with no retry stream adds `null`, and nothing about that makes the
  // provider's own figures an estimate.
  it("keeps provider usage marked measured when no retry stream ran", () => {
    expect(addUsage(turn, null).measured).toBe(true);
    expect(addUsage(turn, undefined).measured).toBe(true);
    expect(normalizeUsage(addUsage(turn, null)).measured).toBe(true);
  });

  it("still degrades to estimated when a real estimate is part of the total", () => {
    expect(addUsage(turn, estimateUsage({ inputChars: 4000, outputChars: 500 })).measured).toBe(false);
  });
});

describe("the estimate fallback", () => {
  it("marks estimated usage so an audit can tell it from measured usage", () => {
    const est = estimateUsage({ inputChars: 7000, outputChars: 3500 });
    expect(est.measured).toBe(false);
    expect(est.outputTokens).toBe(1000);
    expect(normalizeUsage(v6Usage({ input: 10, output: 10 })).measured).toBe(true);
  });

  // Tool definitions, arguments, and results all pass through the model as
  // tokens. An estimate that counts only the prompt and the reply undercounts a
  // tool-heavy Blot turn badly, which is the direction that loses money.
  it("counts tool traffic as input, not just the prompt and reply", () => {
    const promptOnly = estimateUsage({ inputChars: 4000, outputChars: 500 });
    const withTools = estimateUsage({ inputChars: 4000 + 60000, outputChars: 500 });
    expect(withTools.inputTokens).toBeGreaterThan(promptOnly.inputTokens * 10);
  });
});

describe("provider-reported cost wins over our price table", () => {
  // OpenRouter is the only provider we use that returns a dollar figure.
  // Anthropic and Google return token counts only, which is why the price table
  // has to exist at all — but where a real number exists, it is authoritative.
  it("bills OpenRouter's reported cost instead of token math", () => {
    const usage = { ...v6Usage({ input: 10000, output: 500 }), reportedCostUsd: 0.0731 };
    expect(costUsdForLLM("gpt-5.2", usage)).toBe(0.0731);
    // ...and that is NOT what our table would have computed.
    expect(costUsdForLLM("gpt-5.2", v6Usage({ input: 10000, output: 500 }))).not.toBe(0.0731);
  });

  it("reads the cost off OpenRouter provider metadata", () => {
    expect(costFromProviderMetadata({ openrouter: { usage: { cost: 0.0042 } } })).toBe(0.0042);
  });

  // Anthropic and Google send no cost, so these must fall through to the table
  // rather than silently billing zero.
  it("falls back to the price table when no cost is reported", () => {
    for (const pm of [null, undefined, {}, { anthropic: {} }, { openrouter: { usage: {} } }]) {
      expect(costFromProviderMetadata(pm)).toBeNull();
    }
    expect(costUsdForLLM("claude-sonnet", v6Usage({ input: 10000, output: 500 }))).toBeGreaterThan(0);
  });

  it("ignores a zero or malformed reported cost rather than billing nothing", () => {
    for (const bad of [0, -1, "1.23", NaN, null]) {
      const usage = { ...v6Usage({ input: 10000, output: 500 }), reportedCostUsd: bad };
      expect(costUsdForLLM("gpt-5.2", usage), String(bad)).toBeGreaterThan(0);
    }
  });
});
