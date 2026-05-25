import { describe, it, expect } from "vitest";
import { BLOT_FORMAT } from "../voice";

// BLOT_FORMAT is part of the Anthropic prompt-cache prefix for the unified
// Blot agent, the analyst, and the intake conversation. Drift here
// invalidates warm caches for every active conversation across those
// surfaces — snapshot-test the canonical outputs section so any change is
// an intentional one.

describe("BLOT_FORMAT canonical outputs", () => {
  it("contains the section header", () => {
    expect(BLOT_FORMAT).toContain("CANONICAL OUTPUTS. Match these shapes.");
  });

  it("renders primitive-generated examples without banned chars", () => {
    const idx = BLOT_FORMAT.indexOf("CANONICAL OUTPUTS");
    const section = BLOT_FORMAT.slice(idx);
    // Banned chars per the strategist + shared voice rules.
    expect(section).not.toMatch(/[—–;~…“”‘’]/);
  });

  it("byte-stable snapshot — change is intentional", () => {
    const idx = BLOT_FORMAT.indexOf("CANONICAL OUTPUTS");
    expect(BLOT_FORMAT.slice(idx)).toMatchSnapshot();
  });
});
