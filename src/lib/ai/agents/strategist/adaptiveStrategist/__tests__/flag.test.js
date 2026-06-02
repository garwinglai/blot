import { describe, it, expect, afterEach } from "vitest";
import { isAdaptiveStrategistEnabled } from "../flag";

const ORIGINAL = process.env.ADAPTIVE_STRATEGIST_ENABLED;
afterEach(() => {
  if (ORIGINAL === undefined) delete process.env.ADAPTIVE_STRATEGIST_ENABLED;
  else process.env.ADAPTIVE_STRATEGIST_ENABLED = ORIGINAL;
});

describe("isAdaptiveStrategistEnabled", () => {
  it("defaults OFF when unset", () => {
    delete process.env.ADAPTIVE_STRATEGIST_ENABLED;
    expect(isAdaptiveStrategistEnabled()).toBe(false);
  });

  it("OFF for any value other than the exact string 'true'", () => {
    for (const v of ["false", "1", "TRUE", "yes", ""]) {
      process.env.ADAPTIVE_STRATEGIST_ENABLED = v;
      expect(isAdaptiveStrategistEnabled()).toBe(false);
    }
  });

  it("ON only for the exact string 'true'", () => {
    process.env.ADAPTIVE_STRATEGIST_ENABLED = "true";
    expect(isAdaptiveStrategistEnabled()).toBe(true);
  });
});
