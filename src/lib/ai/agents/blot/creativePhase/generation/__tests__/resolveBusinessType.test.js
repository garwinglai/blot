import { describe, it, expect } from "vitest";
import { resolveBusinessType } from "../businessTypeRegisters";

// Lolliday Studio, live 2026-08-13. industry "Professional Services" matched no
// rule, fell through to the no-photo fallback, and the florist got two ads
// art-directed as "a planning card on a matte tablet screen".
const LOLLIDAY = {
  industry: "Professional Services",
  description:
    "Lolliday is a full-service event design and styling studio in Atlanta, offering custom "
    + "balloon installations, invitations, cakes, florals, white bounce house rentals, bespoke "
    + "backdrops and props",
};

describe("resolveBusinessType", () => {
  it("does not turn an event florist into software", () => {
    expect(resolveBusinessType({ ...LOLLIDAY, hasProductPhoto: false })).toBe("local_service");
    expect(resolveBusinessType({ ...LOLLIDAY, hasProductPhoto: true })).toBe("local_service");
  });

  it("reads a generic industry label as a service even with no description", () => {
    expect(resolveBusinessType({ industry: "Professional Services", hasProductPhoto: false }))
      .toBe("local_service");
  });

  it("finds the trade in the description when the label says nothing", () => {
    expect(resolveBusinessType({ industry: "Other", description: "We are a wedding florist" }))
      .toBe("local_service");
    expect(resolveBusinessType({ industry: "", description: "Family-run catering company" }))
      .toBe("local_service");
  });

  // The precision ladder: software is checked first, so a real SaaS keeps its menu.
  it("still recognises software before anything else", () => {
    expect(resolveBusinessType({ industry: "B2B SaaS", description: "A scheduling platform" }))
      .toBe("saas");
    expect(resolveBusinessType({ industry: "Software", description: "services for agencies" }))
      .toBe("saas");
    expect(resolveBusinessType({ industry: "Mobile App" })).toBe("app");
  });

  it("keeps ecommerce brands on the ecommerce menu", () => {
    expect(resolveBusinessType({ industry: "Skincare", description: "We sell serums" }))
      .toBe("ecommerce");
    expect(resolveBusinessType({ industry: "Apparel" })).toBe("ecommerce");
  });

  // The reason generic service words are read off the LABEL only.
  it("does not call a skincare brand a local service for mentioning customer service", () => {
    expect(resolveBusinessType({
      industry: "Skincare",
      description: "Clean beauty serums with award-winning customer service",
    })).toBe("ecommerce");
  });

  it("keeps the original fallbacks when there is nothing to read", () => {
    expect(resolveBusinessType({ hasProductPhoto: true })).toBe("ecommerce");
    expect(resolveBusinessType({ hasProductPhoto: false })).toBe("saas");
    expect(resolveBusinessType()).toBe("ecommerce");
  });

  it("keeps every trade the original list already knew", () => {
    for (const industry of ["Salon", "Dentist", "HVAC", "Roofing", "Restaurant", "Gym"]) {
      expect(resolveBusinessType({ industry })).toBe("local_service");
    }
  });
});
