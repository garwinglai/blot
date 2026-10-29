/**
 * The campaign read runs Opus at medium effort on its own Opus-only chain, and a failed attempt
 * retries on Opus at low effort. Never Sonnet (eval 2026-10-28, see modelRegistry campaignRead).
 */
import { describe, it, expect, vi } from "vitest";

const { generateObjectWithFallback } = vi.hoisted(() => ({ generateObjectWithFallback: vi.fn() }));
vi.mock("@/lib/ai/core/router", () => ({ generateObjectWithFallback, resolveModelConfig: vi.fn() }));

const { reason, analyzerProviderOptions, ANALYZER_EFFORT } = await import("../reason");
const { gatherFacts } = await import("../gatherFacts");
const { buildSyntheticFresh, syntheticContext } = await import("../__fixtures__/syntheticCampaign");
const { CHAINS } = await import("@/lib/ai/core/modelRegistry");

const facts = gatherFacts(buildSyntheticFresh(), syntheticContext());
const answer = { object: { body: "Verdict.\n\nRead.", composite_health: "healthy", recommendations: [], advisories: [], worklist: [] } };
const effortOf = (call) => call[1].providerOptionsFor("claude-opus").anthropic.effort;

describe("the campaign read's model and effort", () => {
  it("is Opus only", () => {
    expect(CHAINS.campaignRead).toEqual(["claude-opus"]);
  });

  it("thinks at medium by default, with no setting to change it", () => {
    expect(ANALYZER_EFFORT).toBe("medium");
    expect(analyzerProviderOptions("claude-opus").anthropic.effort).toBe("medium");
    expect(analyzerProviderOptions("claude-sonnet")).toBeNull();
  });

  it("runs medium first and retries at low on the Opus-only chain", async () => {
    generateObjectWithFallback.mockReset();
    generateObjectWithFallback.mockRejectedValueOnce(new Error("schema miss")).mockResolvedValueOnce(answer);
    const out = await reason(facts, {});
    expect(out.ok).toBe(true);
    const calls = generateObjectWithFallback.mock.calls;
    expect(calls.map((c) => c[0])).toEqual(["campaignRead", "campaignRead"]);
    expect(calls.map(effortOf)).toEqual(["medium", "low"]);
  });
});
