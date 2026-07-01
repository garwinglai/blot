import { describe, it, expect, afterEach } from "vitest";
import { isAdaptiveStrategistEnabled } from "../flag";

const ORIGINAL = process.env.ADAPTIVE_STRATEGIST_ENABLED;
afterEach(() => {
  if (ORIGINAL === undefined) delete process.env.ADAPTIVE_STRATEGIST_ENABLED;
  else process.env.ADAPTIVE_STRATEGIST_ENABLED = ORIGINAL;
});

describe("isAdaptiveStrategistEnabled", () => {
  it("defaults ON when unset (adaptive is the standing plan path)", () => {
    delete process.env.ADAPTIVE_STRATEGIST_ENABLED;
    expect(isAdaptiveStrategistEnabled()).toBe(true);
  });

  it("OFF only for the exact kill-switch string 'false'", () => {
    process.env.ADAPTIVE_STRATEGIST_ENABLED = "false";
    expect(isAdaptiveStrategistEnabled()).toBe(false);
  });

  it("ON for any other value (including 'true', '1', '')", () => {
    for (const v of ["true", "1", "TRUE", "yes", ""]) {
      process.env.ADAPTIVE_STRATEGIST_ENABLED = v;
      expect(isAdaptiveStrategistEnabled()).toBe(true);
    }
  });
});
