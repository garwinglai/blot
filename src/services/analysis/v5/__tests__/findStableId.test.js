import { describe, it, expect } from "vitest";
import { findStableId, STABLE_ID_PREFIX } from "../findStableId";

const baseInput = {
  planId: "plan-uuid-1",
  branchId: "hook_failure",
  affectedTarget: "stage:hook",
  planVersion: 1,
};

describe("findStableId", () => {
  it("returns a string with the v5f_ prefix", () => {
    const id = findStableId(baseInput);
    expect(typeof id).toBe("string");
    expect(id.startsWith(STABLE_ID_PREFIX)).toBe(true);
  });

  it("is deterministic — same inputs yield same id", () => {
    expect(findStableId(baseInput)).toBe(findStableId(baseInput));
  });

  it("differs when planId differs", () => {
    expect(findStableId(baseInput)).not.toBe(findStableId({ ...baseInput, planId: "plan-uuid-2" }));
  });

  it("differs when branchId differs", () => {
    expect(findStableId(baseInput)).not.toBe(findStableId({ ...baseInput, branchId: "click_failure" }));
  });

  it("differs when affectedTarget differs", () => {
    expect(findStableId(baseInput)).not.toBe(findStableId({ ...baseInput, affectedTarget: "stage:click" }));
  });

  it("differs when planVersion differs (regen yields new id)", () => {
    expect(findStableId(baseInput)).not.toBe(findStableId({ ...baseInput, planVersion: 2 }));
  });

  it("returns 16 hex chars after the prefix (64-bit truncated SHA-256)", () => {
    const id = findStableId(baseInput);
    const hex = id.slice(STABLE_ID_PREFIX.length);
    expect(hex).toMatch(/^[a-f0-9]{16}$/);
  });

  it("throws when any required field is missing", () => {
    expect(() => findStableId({})).toThrow();
    expect(() => findStableId({ ...baseInput, planId: undefined })).toThrow();
    expect(() => findStableId({ ...baseInput, branchId: "" })).toThrow();
    expect(() => findStableId({ ...baseInput, affectedTarget: null })).toThrow();
    expect(() => findStableId({ ...baseInput, planVersion: undefined })).toThrow();
  });

  it("planVersion of 0 is accepted (not a missing-field signal)", () => {
    expect(() => findStableId({ ...baseInput, planVersion: 0 })).not.toThrow();
  });
});
