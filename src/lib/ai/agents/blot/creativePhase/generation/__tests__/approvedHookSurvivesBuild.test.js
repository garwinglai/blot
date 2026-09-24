import { describe, it, expect, vi, beforeEach } from "vitest";

/**
 * ⚠️ THE APPROVAL IS THE PRODUCT. An owner reads the hook, presses approve, and the build
 * runs a second copy pass over the same ads. That pass used to be told the approved hook was
 * a starting point ("or a close variant is fine"), and a close variant is what it returned.
 *
 * Live 2026-09-23: approved "An agency wants $2,000 a month to run the ads you're already
 * running", shipped "An agency wants a monthly retainer to run the ads you're already
 * running". The picture had been rendered from the frozen approved scene, so it still read
 * $2,000 — the ad disagreed with its own stored hook and nothing errored. Asking a model to
 * preserve a string is a wish; this is the part that makes it a rule.
 */

const generateObjectWithFallback = vi.fn();
vi.mock("@/lib/ai", () => ({ generateObjectWithFallback: (...a) => generateObjectWithFallback(...a) }));
vi.mock("../buildCohortBriefsPrompt", () => ({ buildCohortBriefsPrompt: () => "PROMPT" }));

const { planCohortBriefs } = await import("../planCohortBriefs");

const APPROVED = "An agency wants $2,000 a month to run the ads you're already running";
// What the model actually returned on the live run.
const DRIFTED = "An agency wants a monthly retainer to run the ads you're already running";

const run = (briefs, boxes) => {
  generateObjectWithFallback.mockResolvedValueOnce({ object: { set_reasoning: "x".repeat(25), briefs } });
  return planCohortBriefs({ creativeCtx: {}, boxes });
};

beforeEach(() => generateObjectWithFallback.mockReset());

describe("an approved hook survives the build", () => {
  it("restores the owner's exact line when the model drifts off it", async () => {
    const out = await run(
      [{ ad_index: 0, hook: DRIFTED, overlay_text: "No retainer" }],
      [{ ad_index: 0, angle: { hook: APPROVED } }],
    );
    expect(out[0].hook).toBe(APPROVED);
  });

  it("keeps the price the owner signed off, not a phrase standing in for it", async () => {
    const out = await run(
      [{ ad_index: 0, hook: DRIFTED, overlay_text: "No retainer" }],
      [{ ad_index: 0, angle: { hook: APPROVED } }],
    );
    expect(out[0].hook).toContain("$2,000");
  });

  it("still lets the model write the hook for an ad with none approved", async () => {
    const written = "Your ads are spending and nobody is reading the results";
    const out = await run(
      [{ ad_index: 0, hook: written }],
      [{ ad_index: 0, angle: { buyer_reason: "no hook approved" } }],
    );
    expect(out[0].hook).toBe(written);
  });

  it("locks each ad to its OWN approved line across a set", async () => {
    const second = "You've spent thousands on ads and still can't say which one is working";
    const out = await run(
      [{ ad_index: 0, hook: DRIFTED }, { ad_index: 1, hook: "a tidier line" }],
      [{ ad_index: 0, angle: { hook: APPROVED } }, { ad_index: 1, angle: { hook: second } }],
    );
    expect(out[0].hook).toBe(APPROVED);
    expect(out[1].hook).toBe(second);
  });

  it("ignores a blank or whitespace-only approved hook", async () => {
    const written = "A real line the model wrote";
    const out = await run(
      [{ ad_index: 0, hook: written }],
      [{ ad_index: 0, angle: { hook: "   " } }],
    );
    expect(out[0].hook).toBe(written);
  });
});
