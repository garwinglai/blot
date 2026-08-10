/**
 * The bug this exists to fix: ONE register menu, written entirely around
 * physical goods ("going into the wash", "absorbing", "folding down"), was
 * steering every ad for every business. A SaaS company handed that menu has
 * nowhere to go, so every ad came back as a person looking stressed at a laptop
 * — the same shot regardless of the angle, which makes the angle work pointless.
 */

import { describe, it, expect } from "vitest";
import {
  resolveBusinessType,
  registersForBusinessType,
  ECOMMERCE_REGISTERS,
  SAAS_REGISTERS,
  CRAFT_BY_TYPE,
} from "../businessTypeRegisters";

describe("resolveBusinessType", () => {
  it.each([
    ["B2B SaaS analytics platform", "saas"],
    ["Marketing automation software", "saas"],
    ["Mobile fitness app", "app"],
    ["Barber shop", "local_service"],
    ["Dentist clinic", "local_service"],
    ["Pet supplies ecommerce", "ecommerce"],
    ["Skincare brand", "ecommerce"],
  ])("reads %s as %s", (industry, expected) => {
    expect(resolveBusinessType({ industry })).toBe(expected);
  });

  it("falls back to ecommerce for an unknown business that HAS a product photo", () => {
    // Unchanged behavior for everyone who worked before this file existed.
    expect(resolveBusinessType({ industry: "", hasProductPhoto: true })).toBe("ecommerce");
  });

  it("does NOT fall back to ecommerce when there is no product photo", () => {
    // A business with nothing to photograph is far more likely to be selling
    // something intangible than to be a shop that skipped an upload — and the
    // ecommerce menu is actively wrong there, since every entry asks for an
    // object that does not exist.
    expect(resolveBusinessType({ industry: "", hasProductPhoto: false })).toBe("saas");
  });

  it("survives junk instead of throwing mid-generation", () => {
    expect(resolveBusinessType()).toBe("ecommerce");
    expect(resolveBusinessType({ industry: null })).toBe("ecommerce");
  });
});

describe("the menus differ in the way that matters", () => {
  it("keeps the original list for ecommerce", () => {
    expect(registersForBusinessType("ecommerce")).toBe(ECOMMERCE_REGISTERS);
  });

  it("gives SaaS a genuinely different menu", () => {
    expect(registersForBusinessType("saas")).toBe(SAAS_REGISTERS);
    expect(SAAS_REGISTERS).not.toEqual(ECOMMERCE_REGISTERS);
  });

  it("never asks a SaaS ad to photograph an object that doesn't exist", () => {
    const text = SAAS_REGISTERS.join(" ").toLowerCase();
    for (const physical of ["into the wash", "absorbing", "folding down", "packshot", "in-situ"]) {
      expect(text).not.toContain(physical);
    }
  });

  it("offers SaaS the interface, a conversation and the output", () => {
    const ids = SAAS_REGISTERS.map((r) => r.split(" - ")[0]);
    expect(ids).toEqual(expect.arrayContaining(["interface hero", "one card, close up", "conversation", "the output"]));
  });

  it("falls back rather than returning nothing for an unknown type", () => {
    expect(registersForBusinessType("nonsense")).toBe(ECOMMERCE_REGISTERS);
  });
});

describe("craft guidance", () => {
  // Two failure modes in opposite directions. Banning photorealism outright
  // swung the output all the way to cartoon illustration, which is not an ad
  // either — so this has to rule out BOTH, not trade one for the other.
  it("rules out the stock-photo failure", () => {
    expect(CRAFT_BY_TYPE.saas).toMatch(/generic person at a laptop/i);
  });

  it("rules out the illustration failure", () => {
    expect(CRAFT_BY_TYPE.saas).toMatch(/no cartoon/i);
    expect(CRAFT_BY_TYPE.saas).toMatch(/flat vector artwork|drawn or painted/i);
  });

  it("demands a readable interface, not screen-shaped texture", () => {
    expect(CRAFT_BY_TYPE.saas).toMatch(/READABLE/);
    expect(CRAFT_BY_TYPE.saas).toMatch(/texture, not proof/i);
  });

  it("keeps photography as the default where there IS something real to shoot", () => {
    expect(CRAFT_BY_TYPE.ecommerce).toMatch(/photorealistic/i);
    expect(CRAFT_BY_TYPE.local_service).toMatch(/photorealistic/i);
  });
});
