import { describe, it, expect } from "vitest";
import { isAdminEmail } from "../requireAdmin";

describe("isAdminEmail", () => {
  it("admits blot.dev addresses regardless of case or stray whitespace", () => {
    expect(isAdminEmail("team@blot.dev")).toBe(true);
    expect(isAdminEmail("Team@Blot.Dev")).toBe(true);
    expect(isAdminEmail(" team@blot.dev ")).toBe(true);
  });

  it("rejects everyone else", () => {
    expect(isAdminEmail("someone@gmail.com")).toBe(false);
    expect(isAdminEmail(null)).toBe(false);
    expect(isAdminEmail(undefined)).toBe(false);
    expect(isAdminEmail("")).toBe(false);
  });

  it("rejects lookalike domains that merely contain blot.dev", () => {
    // The check is a suffix test, so these must not slip through.
    expect(isAdminEmail("attacker@blot.dev.evil.com")).toBe(false);
    expect(isAdminEmail("blot.dev@gmail.com")).toBe(false);
  });
});
