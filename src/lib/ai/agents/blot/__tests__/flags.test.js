/**
 * Feature-flag tests — verifies env-var parsing only.
 *
 * Until runBlot's streaming loop is lifted, this is the only mechanical
 * surface area the cutover depends on. Keep these tests so a stray env-var
 * change (typo, deletion) can't silently break the rollout switch.
 */

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { isUnifiedAgentEnabled, isUnifiedAgentEnabledForUser } from "../flags";

describe("BLOT_UNIFIED_AGENT flag", () => {
  let original;
  beforeEach(() => {
    original = process.env.BLOT_UNIFIED_AGENT;
  });
  afterEach(() => {
    if (original === undefined) delete process.env.BLOT_UNIFIED_AGENT;
    else process.env.BLOT_UNIFIED_AGENT = original;
  });

  it("returns false when env var is unset", () => {
    delete process.env.BLOT_UNIFIED_AGENT;
    expect(isUnifiedAgentEnabled()).toBe(false);
  });

  it("returns false when env var is '0' or 'false'", () => {
    process.env.BLOT_UNIFIED_AGENT = "0";
    expect(isUnifiedAgentEnabled()).toBe(false);
    process.env.BLOT_UNIFIED_AGENT = "false";
    expect(isUnifiedAgentEnabled()).toBe(false);
  });

  it("returns true for '1' or 'true'", () => {
    process.env.BLOT_UNIFIED_AGENT = "1";
    expect(isUnifiedAgentEnabled()).toBe(true);
    process.env.BLOT_UNIFIED_AGENT = "true";
    expect(isUnifiedAgentEnabled()).toBe(true);
  });

  it("per-user wrapper currently mirrors global flag", () => {
    process.env.BLOT_UNIFIED_AGENT = "1";
    expect(isUnifiedAgentEnabledForUser("any-id")).toBe(true);
    process.env.BLOT_UNIFIED_AGENT = "0";
    expect(isUnifiedAgentEnabledForUser("any-id")).toBe(false);
  });
});
