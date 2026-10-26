import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { MODELS } from "@/lib/ai/core/modelRegistry";

/**
 * The dialect table is the one place a wrong value is a hard 400 rather than a
 * degraded answer, so it gets asserted rather than trusted:
 *
 *   - `budgetTokens` is deprecated on Sonnet 4.6 and REMOVED on Opus 4.8 (400).
 *   - `{type:"enabled"}` 400s on Opus 4.8 outright.
 *   - Only `{type:"adaptive"}` auto-enables interleaved thinking, which is the
 *     entire reason this exists — see chatThinking.js.
 *
 * These are also the assertions that would have caught the original bug, where the
 * thinking config was unreachable for every chat turn.
 */

const ANTHROPIC_CHAT = ["claude-sonnet-5", "claude-sonnet", "claude-opus"];

async function loadFresh() {
  vi.resetModules();
  return import("../chatThinking");
}

describe("chatThinkingProviderOptions", () => {
  const original = { ...process.env };
  beforeEach(() => {
    delete process.env.CHAT_THINKING;
    delete process.env.CHAT_EFFORT;
    delete process.env.CHAT_EFFORT_DEEP;
  });
  afterEach(() => {
    process.env = { ...original };
  });

  it("uses the adaptive dialect on both Anthropic chat models, with no budgetTokens", async () => {
    const { chatThinkingProviderOptions } = await loadFresh();
    const resolve = chatThinkingProviderOptions({ mode: "converse" });
    for (const key of ANTHROPIC_CHAT) {
      const opts = resolve(key);
      expect(opts?.anthropic?.thinking, key).toEqual({ type: "adaptive" });
      // Presence, not value: `budgetTokens: undefined` would still serialize a
      // budget_tokens key on some paths, and on Opus 4.8 that is a 400.
      expect(Object.keys(opts.anthropic.thinking), key).toEqual(["type"]);
    }
  });

  it("never emits the enabled dialect, on any model or turn shape", async () => {
    const { chatThinkingProviderOptions } = await loadFresh();
    const turns = [
      { mode: "converse" },
      { mode: "plan" },
      { mode: "analyze" },
      { mode: "converse", needsExtendedThinking: true },
      {},
    ];
    for (const turn of turns) {
      const resolve = chatThinkingProviderOptions(turn);
      for (const key of Object.keys(MODELS)) {
        expect(resolve(key)?.anthropic?.thinking?.type, `${key} / ${JSON.stringify(turn)}`)
          .not.toBe("enabled");
      }
    }
  });

  it("leaves every non-Anthropic-chat model alone so its registry options survive", async () => {
    const { chatThinkingProviderOptions } = await loadFresh();
    const resolve = chatThinkingProviderOptions({ mode: "plan" });
    // gpt-5.2 / o4-mini carry openrouter.usage.include, which is the ONLY source of
    // real OpenRouter cost. Returning anything for them risks displacing it.
    for (const key of Object.keys(MODELS)) {
      if (ANTHROPIC_CHAT.includes(key)) continue;
      expect(resolve(key), key).toBeNull();
    }
  });

  it("spends deep effort on analyze and classifier-flagged turns, not on the whole plan phase", async () => {
    const { chatThinkingProviderOptions } = await loadFresh();
    const effortFor = (turn) => chatThinkingProviderOptions(turn)("claude-sonnet").anthropic.effort;

    expect(effortFor({ mode: "analyze", hasCampaignContext: true })).toBe("max");
    // ⚠️ AND ONLY WITH A CAMPAIGN IN FRONT OF IT. `mode` is classifyMode's guess about
    // one message; the campaign is the evidence. See resolveEffortTier.
    expect(effortFor({ mode: "analyze" })).toBe("low");
    // The load-bearing case: the turn that calls build_campaign can still be
    // "converse", because effectiveMode only flips to "plan" once a working draft
    // exists. needsExtendedThinking is what catches it.
    expect(effortFor({ mode: "converse", needsExtendedThinking: true })).toBe("max");
    // ...and mode alone must not buy depth inside a planning conversation, or every
    // "what's your budget" turn pays for max-effort reasoning again.
    expect(effortFor({ mode: "plan", needsExtendedThinking: true })).toBe("max");
    expect(effortFor({ mode: "plan" })).toBe("low");
    expect(effortFor({ mode: "converse" })).toBe("low");
  });

  it("maps the three tiers onto three distinct efforts", async () => {
    const { chatThinkingProviderOptions, EFFORT_TIERS } = await loadFresh();
    const effortFor = (turn) => chatThinkingProviderOptions(turn)("claude-sonnet").anthropic.effort;

    expect(effortFor({ mode: "plan", tier: EFFORT_TIERS.BASE })).toBe("low");
    expect(effortFor({ mode: "plan", tier: EFFORT_TIERS.MID })).toBe("medium");
    expect(effortFor({ mode: "plan", tier: EFFORT_TIERS.DEEP })).toBe("max");
    // ⚠️ The regression that forced a middle tier: mid must NOT collapse into max.
    // When angles and pictures were "deep", five of seven turns in a live build ran
    // at max and the median turn went from 29s to 64s.
    expect(effortFor({ mode: "plan", tier: EFFORT_TIERS.MID }))
      .not.toBe(effortFor({ mode: "plan", tier: EFFORT_TIERS.DEEP }));
    // An unknown tier degrades to base rather than throwing or overspending.
    expect(effortFor({ mode: "plan", tier: "enormous" })).toBe("low");
  });

  /**
   * ⚠️ THIS TEST ASSERTED THAT THE CLASSIFIER COULD FORCE max ONTO A BEAT-PRICED
   * TURN, AND THAT WAS THE LATENCY BUG WRITTEN DOWN.
   *
   * Live on 2026-09-10 the owner typed "give me more angles to consider". The beat
   * ladder priced that turn MID; the classifier raised it to DEEP; the turn spent
   * 4,819 output tokens and 111.8 seconds of wall clock to produce a 379-token
   * reply. Across this account's stamped turns, classifier-forced DEEP averages
   * 4,328 output tokens against 1,977 for a beat-assigned MID, and turn duration
   * tracks output tokens at r = 0.78.
   *
   * The classifier still earns a raise on a turn nobody priced — it is the only
   * thing that catches a build turn still labelled "converse". It no longer
   * overrules a caller that already said what the turn is.
   */
  it("lets analyze force the top tier, and lets the classifier raise but not overrule", async () => {
    const { chatThinkingProviderOptions, EFFORT_TIERS } = await loadFresh();
    const effortFor = (turn) => chatThinkingProviderOptions(turn)("claude-sonnet").anthropic.effort;

    // The live-campaign read is the crown jewel and stays expensive on purpose.
    expect(effortFor({ mode: "analyze", tier: EFFORT_TIERS.BASE, hasCampaignContext: true })).toBe("max");
    // The same label with no campaign in scope buys nothing.
    expect(effortFor({ mode: "analyze", tier: EFFORT_TIERS.BASE })).toBe("low");

    // Nobody priced this turn, so the classifier's judgment is the only signal.
    expect(effortFor({ mode: "plan", needsExtendedThinking: true })).toBe("max");

    // The caller priced it. The classifier may raise it one notch, never to max.
    expect(effortFor({ mode: "plan", needsExtendedThinking: true, tier: EFFORT_TIERS.BASE })).toBe("medium");
    expect(effortFor({ mode: "plan", needsExtendedThinking: true, tier: EFFORT_TIERS.MID })).toBe("medium");

    // A caller that asked for the top tier by name still gets it.
    expect(effortFor({ mode: "plan", needsExtendedThinking: true, tier: EFFORT_TIERS.DEEP })).toBe("max");
  });

  it("keeps effort inside the provider's enum", async () => {
    const { chatThinkingProviderOptions } = await loadFresh();
    // @ai-sdk/anthropic 3.0.38 parses effort as low|medium|high|max. `xhigh` exists
    // in the API on some models but fails the provider's own zod parse first.
    const allowed = ["low", "medium", "high", "max"];
    for (const turn of [{ mode: "converse" }, { mode: "plan" }]) {
      const resolve = chatThinkingProviderOptions(turn);
      for (const key of ANTHROPIC_CHAT) {
        expect(allowed, `${key} / ${turn.mode}`).toContain(resolve(key).anthropic.effort);
      }
    }
  });

  it("honors the env overrides for both effort tiers", async () => {
    process.env.CHAT_EFFORT = "medium";
    process.env.CHAT_EFFORT_DEEP = "high";
    const { chatThinkingProviderOptions } = await loadFresh();
    expect(chatThinkingProviderOptions({ mode: "converse" })("claude-sonnet").anthropic.effort).toBe("medium");
    expect(
      chatThinkingProviderOptions({ mode: "analyze", hasCampaignContext: true })("claude-sonnet")
        .anthropic.effort,
    ).toBe("high");
  });

  it("CHAT_THINKING=0 is a complete kill switch", async () => {
    process.env.CHAT_THINKING = "0";
    const { chatThinkingProviderOptions } = await loadFresh();
    for (const turn of [{ mode: "plan" }, { mode: "analyze" }, { mode: "converse" }]) {
      const resolve = chatThinkingProviderOptions(turn);
      for (const key of Object.keys(MODELS)) {
        expect(resolve(key), `${key} / ${turn.mode}`).toBeNull();
      }
    }
  });

  it("resolves every registered model without throwing", async () => {
    const { chatThinkingProviderOptions } = await loadFresh();
    const resolve = chatThinkingProviderOptions({ mode: "plan" });
    // Coverage guard. Adding a model to the registry without deciding its thinking
    // dialect should fail here, not ship a 400 to a live campaign build.
    expect(Object.keys(MODELS).length).toBeGreaterThan(0);
    for (const key of Object.keys(MODELS)) {
      expect(() => resolve(key), key).not.toThrow();
    }
  });
});

describe("resolveEffortTier", () => {
  it("is total over the turn shapes the stream layer can hand it", async () => {
    const { resolveEffortTier, EFFORT_TIERS } = await loadFresh();
    expect(resolveEffortTier({ mode: "analyze", hasCampaignContext: true })).toBe(EFFORT_TIERS.DEEP);
    expect(resolveEffortTier({ mode: "analyze" })).toBe(EFFORT_TIERS.BASE);
    expect(resolveEffortTier({ needsExtendedThinking: true })).toBe(EFFORT_TIERS.DEEP);
    expect(resolveEffortTier({ mode: "converse" })).toBe(EFFORT_TIERS.BASE);
    expect(resolveEffortTier({})).toBe(EFFORT_TIERS.BASE);
    expect(resolveEffortTier()).toBe(EFFORT_TIERS.BASE);
  });

  it("does not treat the planning phase as a reason to reason deeply", async () => {
    const { resolveEffortTier, EFFORT_TIERS } = await loadFresh();
    // `plan` is a property of the CONVERSATION, not of the message. Every turn from
    // the first budget question to launch is "plan", so keying depth off it meant
    // always-on max effort — 87% of generated tokens were reasoning the user never
    // saw.
    expect(resolveEffortTier({ mode: "plan" })).toBe(EFFORT_TIERS.BASE);
    expect(resolveEffortTier({ mode: "plan", needsExtendedThinking: true })).toBe(EFFORT_TIERS.DEEP);
  });

  it("passes a caller's tier through untouched, and is idempotent on one", async () => {
    const { resolveEffortTier, EFFORT_TIERS } = await loadFresh();
    // runBlot resolves the tier once and chatStreamUnified forwards it, so feeding
    // a resolved tier back in must not escalate it a second time.
    for (const tier of Object.values(EFFORT_TIERS)) {
      const once = resolveEffortTier({ mode: "plan", tier });
      expect(resolveEffortTier({ mode: "plan", tier: once }), tier).toBe(once);
    }
    expect(resolveEffortTier({ mode: "plan", tier: EFFORT_TIERS.MID })).toBe(EFFORT_TIERS.MID);
  });
});
