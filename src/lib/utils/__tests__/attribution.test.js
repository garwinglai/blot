import { describe, it, expect } from "vitest";
import {
  readTouch, mergeTouch, parseAttribution, serializeAttribution, toFbc, isMetaTouch,
} from "../attribution";

const T1 = "2026-08-20T20:00:00.000Z";
const T2 = "2026-08-21T09:00:00.000Z";

describe("reading a touch off the URL", () => {
  it("keeps the click id and the campaign tags", () => {
    const t = readTouch("?fbclid=ABC123&utm_source=meta&utm_campaign=leads_aug", T1);
    expect(t).toEqual({ fbclid: "ABC123", utm_source: "meta", utm_campaign: "leads_aug", at: T1 });
  });

  it("returns null when there is nothing to record", () => {
    expect(readTouch("", T1)).toBe(null);
    expect(readTouch("?page=2", T1)).toBe(null);
  });

  it("ignores empty values rather than storing blanks", () => {
    expect(readTouch("?fbclid=&utm_source=", T1)).toBe(null);
  });
});

describe("first and last touch", () => {
  it("records both from a single first visit", () => {
    const t = readTouch("?fbclid=A", T1);
    expect(mergeTouch(null, t)).toEqual({ first: t, last: t });
  });

  it("keeps the original first touch and moves last", () => {
    const a = readTouch("?fbclid=A", T1);
    const b = readTouch("?fbclid=B", T2);
    const merged = mergeTouch(mergeTouch(null, a), b);
    expect(merged.first.fbclid).toBe("A");   // who introduced them
    expect(merged.last.fbclid).toBe("B");    // what Meta will credit
  });

  /**
   * ⚠️ THE CASE THAT LOSES ATTRIBUTION IF YOU GET IT WRONG. People click an ad,
   * leave, and come back by typing the address. Treating that untagged return
   * as "last touch" blanks the click id and the signup reads as organic.
   */
  it("an untagged return visit erases nothing", () => {
    const a = mergeTouch(null, readTouch("?fbclid=A", T1));
    expect(mergeTouch(a, readTouch("", T2))).toEqual(a);
  });
});

describe("cookie round trip", () => {
  it("survives serialize and parse, encoding included", () => {
    const v = mergeTouch(null, readTouch("?fbclid=A%20B&utm_campaign=a+b", T1));
    expect(parseAttribution(serializeAttribution(v))).toEqual(v);
  });

  it("treats a corrupt cookie as absent rather than throwing", () => {
    expect(parseAttribution("not json")).toBe(null);
    expect(parseAttribution("")).toBe(null);
  });
});

describe("rebuilding Meta's _fbc", () => {
  it("uses the CLICK time, not now — Meta matches on the original", () => {
    expect(toFbc({ fbclid: "XYZ", at: T1 })).toBe(`fb.1.${Date.parse(T1)}.XYZ`);
  });

  it("is null without a click id or a usable time", () => {
    expect(toFbc({ utm_source: "meta", at: T1 })).toBe(null);
    expect(toFbc({ fbclid: "XYZ", at: "nonsense" })).toBe(null);
  });
});

describe("was this a Meta click", () => {
  it("trusts fbclid outright", () => {
    expect(isMetaTouch({ fbclid: "A" })).toBe(true);
  });

  it("accepts the utm_source values our own ads write", () => {
    expect(isMetaTouch({ utm_source: "meta" })).toBe(true);
    expect(isMetaTouch({ utm_source: "Facebook" })).toBe(true);
  });

  it("says no to everything else", () => {
    expect(isMetaTouch({ utm_source: "newsletter" })).toBe(false);
    expect(isMetaTouch(null)).toBe(false);
  });
});
