import { describe, it, expect } from "vitest";
import { formatMoney, moneySymbol, minorUnitDivisor } from "../money";

describe("formatMoney — USD output stays byte-identical to what it replaces", () => {
  // The sweep lands incrementally, so a converted site and an unconverted one
  // sit side by side on the same screen. These are the exact strings the
  // hand-rolled template literals produced.

  it('"exact" matches the old `$${(cents / 100).toFixed(2)}`', () => {
    expect(formatMoney(5900, "USD", { precision: "exact" })).toBe("$59.00");
    expect(formatMoney(5950, "USD", { precision: "exact" })).toBe("$59.50");
    expect(formatMoney(0, "USD", { precision: "exact" })).toBe("$0.00");
  });

  it('"whole" matches the old toLocaleString with 0 fraction digits', () => {
    expect(formatMoney(5900, "USD", { precision: "whole" })).toBe("$59");
    expect(formatMoney(123400, "USD", { precision: "whole" })).toBe("$1,234");
  });

  it('"auto" drops a trailing .00 but keeps real cents', () => {
    expect(formatMoney(5900, "USD")).toBe("$59");
    expect(formatMoney(5950, "USD")).toBe("$59.50");
  });

  it("defaults to USD when no currency is given", () => {
    expect(formatMoney(5900)).toBe("$59");
  });
});

describe("formatMoney — other currencies", () => {
  it("uses the currency symbol with en-US shape, not the local shape", () => {
    // "€59.00", never "59,00 €" — server prompt strings and client tables have
    // to agree, and the UI around them is English.
    expect(formatMoney(5900, "EUR", { precision: "exact" })).toBe("€59.00");
    expect(formatMoney(123400, "EUR", { precision: "whole" })).toBe("€1,234");
    expect(formatMoney(5900, "GBP", { precision: "exact" })).toBe("£59.00");
  });

  it("is case-insensitive about the code", () => {
    expect(formatMoney(5900, "eur", { precision: "exact" })).toBe("€59.00");
  });
});

describe("formatMoney — zero-decimal currencies", () => {
  // Meta returns amounts in the currency's MINOR unit. JPY has none, so 5900
  // means ¥5,900. Dividing by 100 would under-report spend by 100x.
  it("does not divide yen by 100", () => {
    expect(formatMoney(5900, "JPY")).toBe("¥5,900");
    expect(formatMoney(5900, "JPY", { precision: "exact" })).toBe("¥5,900");
  });

  it("reports the right divisor", () => {
    expect(minorUnitDivisor("USD")).toBe(100);
    expect(minorUnitDivisor("JPY")).toBe(1);
    expect(minorUnitDivisor("KRW")).toBe(1);
  });
});

describe("formatMoney — bad input never throws", () => {
  it("treats null, undefined and NaN as zero", () => {
    expect(formatMoney(null, "USD", { precision: "exact" })).toBe("$0.00");
    expect(formatMoney(undefined, "USD", { precision: "exact" })).toBe("$0.00");
    expect(formatMoney(Number.NaN, "USD", { precision: "exact" })).toBe("$0.00");
  });

  it("treats an empty or null currency as the USD default", () => {
    // A row whose ad_account_currency was never written must still render.
    expect(formatMoney(5900, "", { precision: "exact" })).toBe("$59.00");
    expect(formatMoney(5900, null, { precision: "exact" })).toBe("$59.00");
  });

  it("shows an unknown code as a prefix rather than guessing a symbol", () => {
    // Intl separates the code from the number with a NON-BREAKING space (U+00A0),
    // not a plain one. Normalized here so the assertion says what it means.
    const out = formatMoney(5900, "XYZ", { precision: "exact" }).replace(/ /g, " ");
    expect(out).toBe("XYZ 59.00");
  });
});

describe("moneySymbol", () => {
  it("returns the glyph", () => {
    expect(moneySymbol("USD")).toBe("$");
    expect(moneySymbol("EUR")).toBe("€");
    expect(moneySymbol()).toBe("$");
  });

  it("falls back to the code when there is no glyph", () => {
    expect(moneySymbol("XYZ")).toBe("XYZ");
  });
});
