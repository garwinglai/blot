/**
 * The age of a page read, said the same way everywhere it is said.
 *
 * ⚠️ THIS IS THE DISCLOSURE THAT HAS TO HOLD. A campaign build reuses a landing-page analysis for up
 * to a week, and the build note asks Blot to say how old it is — Blot dropped that sentence on three
 * consecutive live builds, presenting a two-hour-old read as a fresh look. So the pill and the
 * report render it from data instead, and this is what they render.
 */
import { describe, it, expect } from "vitest";
import { ageInWords, ageShort } from "../ageInWords";

const NOW = "2026-08-29T00:42:56Z";
const ago = (h, m = 0) => new Date(Date.parse(NOW) - (h * 60 + m) * 60000).toISOString();

describe("ageInWords", () => {
  // ⚠️ THE BUG THIS EXISTS TO STOP. Everything under a day used to be "earlier today", so 92 minutes
  // and 20 hours sounded identical — and neither sounded worth questioning.
  it.each([
    [ago(0, 25), /25 minutes ago/],
    [ago(1), /an hour ago/],
    [ago(2, 30), /2 hours ago/],
    [ago(23), /23 hours ago/],
    [ago(30), /yesterday/],
    [ago(24 * 4), /4 days ago/],
  ])("resolves %s", (at, pattern) => {
    expect(ageInWords(at, NOW)).toMatch(pattern);
  });

  it("never says something happened in the future when clocks disagree", () => {
    expect(ageInWords(new Date(Date.parse(NOW) + 60000).toISOString(), NOW)).toMatch(/1 minutes ago/);
  });

  it("degrades to a vague word rather than a wrong number", () => {
    expect(ageInWords(null)).toBe("earlier");
    expect(ageInWords("not a date")).toBe("earlier");
  });
});

describe("ageShort — the same fact at pill width", () => {
  it.each([
    [ago(0, 25), "25m"],
    [ago(2), "2h"],
    [ago(23), "23h"],
    [ago(24 * 3), "3d"],
  ])("renders %s compactly", (at, expected) => {
    expect(ageShort(at, NOW)).toBe(expected);
  });

  // A read from THIS turn needs no qualifier: a bare pill already reads as "just now", and a "0m"
  // badge would be noise on the row above the message box.
  it("is null when there is nothing to disclose", () => {
    expect(ageShort(null)).toBeNull();
    expect(ageShort("nonsense")).toBeNull();
  });
});
