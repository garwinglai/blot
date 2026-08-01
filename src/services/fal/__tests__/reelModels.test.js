import { describe, it, expect } from "vitest";
import { REEL_MODELS, reelModelForId, DEFAULT_REEL_MODEL } from "../models";

const args = { imageUrl: "https://cdn/x.png", prompt: "slow push-in", durationSec: 5 };

describe("REEL_MODELS buildInput — generate_audio toggle", () => {
  for (const id of Object.keys(REEL_MODELS)) {
    it(`${id}: audio ON by default, OFF when generateAudio:false`, () => {
      const on = REEL_MODELS[id].buildInput(args);
      const off = REEL_MODELS[id].buildInput({ ...args, generateAudio: false });
      // Default (composer) keeps audio; product-motion forces it off to dodge the
      // generated-audio content-policy check.
      expect(on.generate_audio).toBe(true);
      expect(off.generate_audio).toBe(false);
    });
  }

  it("reelModelForId defaults to seedance for an unknown/undefined id", () => {
    expect(reelModelForId(undefined)).toBe(REEL_MODELS[DEFAULT_REEL_MODEL]);
    expect(reelModelForId("nope")).toBe(REEL_MODELS[DEFAULT_REEL_MODEL]);
  });
});
