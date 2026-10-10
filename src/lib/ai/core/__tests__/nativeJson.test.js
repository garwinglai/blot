import { describe, it, expect } from "vitest";
import { z } from "zod";
import { relaxForAnthropic, nativeObjectSchema, withNativeOutput } from "../nativeJson";

// pickBets' shape: Anthropic refused it natively ("minItems [6, ∞] not supported", 2026-10-10).
const bets = z.object({
  bets: z.array(z.object({ bet: z.string() })).min(6).max(14),
  picks: z.array(z.object({ bet: z.string() })).length(3),
  maybe: z.array(z.string()).max(1),
});

describe("native structured output for Claude", () => {
  it("takes off the array bounds Anthropic refuses", async () => {
    const sent = relaxForAnthropic(await nativeObjectSchema(bets).jsonSchema);
    expect(sent.properties.bets.minItems).toBeUndefined();
    expect(sent.properties.bets.maxItems).toBeUndefined();
    expect(sent.properties.picks.minItems).toBeUndefined();
    expect(sent.properties.maybe.maxItems).toBeUndefined();
  });

  it("still holds an answer to the full schema", async () => {
    const schema = nativeObjectSchema(bets);
    const two = { bets: [{ bet: "a" }, { bet: "b" }], picks: [{ bet: "a" }, { bet: "b" }, { bet: "c" }], maybe: [] };
    expect((await schema.validate(two)).success).toBe(false);
    const six = { ...two, bets: Array.from({ length: 6 }, (_, i) => ({ bet: String(i) })) };
    expect((await schema.validate(six)).success).toBe(true);
  });

  it("switches the mode on and keeps the caller's thinking settings", () => {
    expect(withNativeOutput({ anthropic: { thinking: { type: "adaptive" }, effort: "high" } }).anthropic)
      .toEqual({ thinking: { type: "adaptive" }, effort: "high", structuredOutputMode: "outputFormat" });
    expect(withNativeOutput(undefined).anthropic.structuredOutputMode).toBe("outputFormat");
  });
});
