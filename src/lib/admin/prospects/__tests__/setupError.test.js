import { describe, it, expect } from "vitest";
import { isSetupError, raise, SETUP_REQUIRED } from "../setupError";

describe("isSetupError", () => {
  it("recognises the exact PostgREST message that crashed the page", () => {
    expect(isSetupError({
      code: "PGRST205",
      message: "Could not find the table 'public.prospect_lists' in the schema cache",
    })).toBe(true);
  });

  it("recognises a missing column, which is the same setup step", () => {
    expect(isSetupError({ code: "PGRST204" })).toBe(true);
    expect(isSetupError({ code: "42703" })).toBe(true);
  });

  it("recognises the raw Postgres undefined_table code", () => {
    expect(isSetupError({ code: "42P01" })).toBe(true);
  });

  it("does NOT swallow a real failure", () => {
    // A permissions error or a constraint violation is a bug, and telling
    // someone to run a migration would send them the wrong way entirely.
    expect(isSetupError({ code: "23505", message: "duplicate key value" })).toBe(false);
    expect(isSetupError({ code: "42501", message: "permission denied" })).toBe(false);
    expect(isSetupError({ message: "fetch failed" })).toBe(false);
    expect(isSetupError(null)).toBe(false);
  });
});

describe("raise", () => {
  it("tags a setup error so the page can render instructions", () => {
    expect(() => raise({ code: "PGRST205", message: "gone" }, "listLists"))
      .toThrow(/listLists: gone/);
    try { raise({ code: "PGRST205", message: "gone" }, "listLists"); }
    catch (e) { expect(e.code).toBe(SETUP_REQUIRED); }
  });

  it("leaves a real error untagged so it reaches the error boundary", () => {
    try { raise({ code: "23505", message: "dupe" }, "addMembers"); }
    catch (e) { expect(e.code).toBeUndefined(); }
  });
});
