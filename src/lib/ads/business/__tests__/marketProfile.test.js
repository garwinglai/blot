import { describe, it, expect } from "vitest";
import { resolveMarket, copyLanguageFor, netOfTax, grossOfTax } from "../marketProfile";

const EUR_INTEGRATION = { metadata: { ad_account_currency: "EUR" } };
const DE_PLAN = { campaigns: [{ ad_sets: [{ targeting: { geo_locations: { countries: ["DE"] } } }] }] };

describe("resolveMarket — reading the facts", () => {
  it("takes currency from the connected ad account", () => {
    expect(resolveMarket({ integration: EUR_INTEGRATION }).currency).toBe("EUR");
    expect(resolveMarket({}).currency).toBe("USD");
  });

  it("takes country from the plan being worked on", () => {
    expect(resolveMarket({ planData: DE_PLAN }).country).toBe("DE");
  });

  it("does not inherit pickCurrentCountry's US default when there is no plan", () => {
    // pickCurrentCountry returns "US" for a null plan. Treating that as a real
    // answer would assert an American market for every business with no campaign.
    expect(resolveMarket({ integration: EUR_INTEGRATION }).country).toBeNull();
  });

  it("infers the country from the ad account timezone when nothing else knows", () => {
    // The real Memio Care case: a fresh signup with a Europe/Berlin account, no
    // saved country, no address and no plan. Without this Blot never works out
    // it is German and never asks the language question.
    const berlin = { metadata: { ad_account_currency: "EUR", ad_account_timezone: "Europe/Berlin" } };
    const m = resolveMarket({ integration: berlin });
    expect(m.country).toBe("DE");
    expect(m.needsLanguageAsk).toBe(true);
    expect(m.suggestedLanguage).toEqual({ code: "de", name: "German" });
  });

  it("does not guess a country from a US timezone", () => {
    const la = { metadata: { ad_account_currency: "USD", ad_account_timezone: "America/Los_Angeles" } };
    const m = resolveMarket({ integration: la });
    expect(m.country).toBeNull();
    expect(m.needsTaxAsk).toBe(false);
    expect(m.needsLanguageAsk).toBe(false);
  });

  it("lets a real answer outrank the timezone guess", () => {
    const berlin = { metadata: { ad_account_timezone: "Europe/Berlin" } };
    expect(resolveMarket({ integration: berlin, profileCountry: "AT" }).country).toBe("AT");
  });

  it("falls back through saved market, saved geo intent, then the profile", () => {
    expect(resolveMarket({ campaignDefaults: { market: { country: "FR" } } }).country).toBe("FR");
    expect(resolveMarket({ campaignDefaults: { geo: { intent: { country: "IT" } } } }).country).toBe("IT");
    expect(resolveMarket({ profileCountry: "NL" }).country).toBe("NL");
  });
});

describe("resolveMarket — what to ask", () => {
  it("asks about tax on a non-USD account", () => {
    expect(resolveMarket({ integration: EUR_INTEGRATION }).needsTaxAsk).toBe(true);
  });

  it("asks about tax in a tax-inclusive market even when billing is USD", () => {
    expect(resolveMarket({ planData: DE_PLAN }).needsTaxAsk).toBe(true);
  });

  it("does not ask a plain US advertiser about tax", () => {
    const us = { campaigns: [{ ad_sets: [{ targeting: { geo_locations: { countries: ["US"] } } }] }] };
    expect(resolveMarket({ planData: us }).needsTaxAsk).toBe(false);
  });

  it("stops asking once answered, either way", () => {
    const answered = (tax) => resolveMarket({ integration: EUR_INTEGRATION, campaignDefaults: { market: { tax } } });
    expect(answered({ asked: true, inclusive: true, rate_pct: 19 }).needsTaxAsk).toBe(false);
    expect(answered({ asked: true, inclusive: false }).needsTaxAsk).toBe(false);
  });

  it("asks about language only where it has a concrete one to propose", () => {
    const de = resolveMarket({ planData: DE_PLAN });
    expect(de.needsLanguageAsk).toBe(true);
    expect(de.suggestedLanguage).toEqual({ code: "de", name: "German" });

    const gb = { campaigns: [{ ad_sets: [{ targeting: { geo_locations: { countries: ["GB"] } } }] }] };
    expect(resolveMarket({ planData: gb }).needsLanguageAsk).toBe(false);
  });
});

describe("localLawRisk — only where the rules are not the ones Blot knows", () => {
  const de = (industry) => resolveMarket({ planData: DE_PLAN, industry }).localLawRisk;

  it("flags a supplement brand advertising into Germany", () => {
    // The real Memio Care shape. EU Reg 1924/2006 is the concrete bite here:
    // "improves memory" is not an authorised claim, and Blot writes it by default.
    expect(de("Health & Wellness")).toMatch(/1924\/2006/);
  });

  it("covers the categories a regulator actually polices, not Meta's list", () => {
    // Meta restricts none of these three; most of Europe restricts all of them.
    expect(de("Finance & Insurance")).toBeTruthy();
    expect(de("Legal Services")).toBeTruthy();
    expect(de("Health Services (clinics, dental, chiropractic)")).toBeTruthy();
  });

  it("stays quiet for an unregulated category in the same market", () => {
    // A German clothing brand gets nothing. Warning everyone teaches people to
    // ignore the warning.
    expect(de("Fashion & Apparel")).toBeNull();
    expect(de("Technology & SaaS")).toBeNull();
    expect(de(null)).toBeNull();
  });

  it("stays quiet for a US advertiser in a regulated category", () => {
    // "The rules here are not the ones I know" is nonsense advice in America.
    const us = { campaigns: [{ ad_sets: [{ targeting: { geo_locations: { countries: ["US"] } } }] }] };
    expect(resolveMarket({ planData: us, industry: "Health & Wellness" }).localLawRisk).toBeNull();
  });

  it("stays quiet when the country is unknown", () => {
    // ⚠️ Without this an unresolved country would fire the warning at every US
    // supplement brand whose country we simply failed to read.
    expect(resolveMarket({ industry: "Health & Wellness" }).localLawRisk).toBeNull();
  });

  it("still fires on a non-canonical label variant", () => {
    // `industry` is a plain text column older than the canonical list, so it
    // holds variants. Dropping a legal warning on a string mismatch is the
    // expensive way to be wrong; a spurious one only costs a sentence.
    expect(de("health & wellness")).toBeTruthy();
    expect(de("Health and Wellness")).toBeTruthy();
    expect(de("  Health & Wellness  ")).toBeTruthy();
  });

  it("does not match a merely adjacent category", () => {
    expect(de("Fitness Studios & Gyms")).toBeNull();
    expect(de("Health")).toBeNull();
  });
});

describe("copyLanguageFor — English is the silent default", () => {
  it("returns null until the owner has actually answered", () => {
    expect(copyLanguageFor({ copyLanguage: null })).toBeNull();
    expect(copyLanguageFor({ copyLanguage: { code: "de", name: "German" } })).toBeNull();
  });

  it("returns the language once confirmed", () => {
    const m = { copyLanguage: { asked: true, code: "de", name: "German" } };
    expect(copyLanguageFor(m)).toEqual({ code: "de", name: "German" });
  });

  it("treats a confirmed English answer as no directive at all", () => {
    expect(copyLanguageFor({ copyLanguage: { asked: true, code: "en", name: "English" } })).toBeNull();
  });
});

describe("netOfTax — a no-op until confirmed", () => {
  const CONFIRMED = { asked: true, inclusive: true, rate_pct: 19 };

  it("strips German VAT from a gross shelf price", () => {
    // €49.00 gross at 19% is €41.18 net. Break-even off the gross would be 19%
    // too generous, which is how Blot calls a losing campaign profitable.
    expect(netOfTax(4900, CONFIRMED)).toBe(4118);
  });

  it("changes nothing without a confirmed answer", () => {
    expect(netOfTax(4900, null)).toBe(4900);
    expect(netOfTax(4900, { inclusive: true, rate_pct: 19 })).toBe(4900); // never asked
    expect(netOfTax(4900, { asked: true, inclusive: false })).toBe(4900);
  });

  it("ignores a nonsense rate rather than distorting the number", () => {
    expect(netOfTax(4900, { asked: true, inclusive: true, rate_pct: 0 })).toBe(4900);
    expect(netOfTax(4900, { asked: true, inclusive: true, rate_pct: 120 })).toBe(4900);
    expect(netOfTax(4900, { asked: true, inclusive: true, rate_pct: null })).toBe(4900);
  });

  it("passes through null and undefined untouched", () => {
    expect(netOfTax(null, CONFIRMED)).toBeNull();
    expect(netOfTax(undefined, CONFIRMED)).toBeUndefined();
  });
});

describe("grossOfTax — putting a net figure back into shelf-price terms", () => {
  const CONFIRMED = { asked: true, inclusive: true, rate_pct: 19 };

  it("re-grosses a net amount", () => {
    expect(grossOfTax(4118, CONFIRMED)).toBe(4900);
  });

  it("round-trips with netOfTax to within a cent", () => {
    for (const gross of [4900, 12995, 999, 250000]) {
      const back = grossOfTax(netOfTax(gross, CONFIRMED), CONFIRMED);
      expect(Math.abs(back - gross)).toBeLessThanOrEqual(1);
    }
  });

  it("is a no-op without a confirmed answer, like its inverse", () => {
    expect(grossOfTax(4118, null)).toBe(4118);
    expect(grossOfTax(4118, { inclusive: true, rate_pct: 19 })).toBe(4118);
    expect(grossOfTax(4118, { asked: true, inclusive: false })).toBe(4118);
  });
});
