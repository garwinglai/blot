import { describe, it, expect } from "vitest";
import { splitFullName, joinName, nameColumns } from "../personName";

describe("splitFullName", () => {
  it("splits a two-part Google name", () => {
    expect(splitFullName("Austin Sheagley")).toEqual({ first: "Austin", last: "Sheagley" });
  });

  it("treats a one-word name as a first name, not a surname", () => {
    // Real signups: "Homitage", "ignite" — Google returns whatever they typed.
    expect(splitFullName("Homitage")).toEqual({ first: "Homitage", last: "" });
  });

  it("keeps a multi-part surname whole", () => {
    expect(splitFullName("Ada van der Berg")).toEqual({ first: "Ada", last: "van der Berg" });
  });

  it("leaves the user's own capitalisation alone", () => {
    expect(splitFullName("paloma santos")).toEqual({ first: "paloma", last: "santos" });
  });

  it("survives missing, blank and non-string input", () => {
    expect(splitFullName(null)).toEqual({ first: "", last: "" });
    expect(splitFullName("   ")).toEqual({ first: "", last: "" });
    expect(splitFullName(42)).toEqual({ first: "", last: "" });
  });
});

describe("joinName", () => {
  it("joins both halves", () => {
    expect(joinName("Austin", "Sheagley")).toBe("Austin Sheagley");
  });

  it("returns null rather than an empty or ragged string", () => {
    expect(joinName("", "")).toBeNull();
    expect(joinName("  ", null)).toBeNull();
    expect(joinName("Homitage", "")).toBe("Homitage");
  });
});

describe("nameColumns", () => {
  it("mirrors a full name onto its three columns", () => {
    expect(nameColumns({ first: "Austin", last: "Sheagley" })).toEqual({
      f_name: "Austin",
      l_name: "Sheagley",
      full_name: "Austin Sheagley",
    });
  });

  it("stores a first-name-only user without a blank last name", () => {
    expect(nameColumns({ first: "Homitage", last: "" })).toEqual({
      f_name: "Homitage",
      l_name: null,
      full_name: "Homitage",
    });
  });

  it("writes nothing when a save carries no name, so it can't blank one", () => {
    // Every state POST sends the whole blob; an unrelated step must not wipe this.
    expect(nameColumns(undefined)).toEqual({});
    expect(nameColumns({})).toEqual({});
    expect(nameColumns({ first: "   ", last: "Smith" })).toEqual({});
  });

  it("lets a real save clear a last name the user removed", () => {
    expect(nameColumns({ first: "Ada", last: "" }).l_name).toBeNull();
  });

  it("trims what the user typed", () => {
    expect(nameColumns({ first: "  Ada  ", last: "  Lovelace " })).toEqual({
      f_name: "Ada",
      l_name: "Lovelace",
      full_name: "Ada Lovelace",
    });
  });
});
