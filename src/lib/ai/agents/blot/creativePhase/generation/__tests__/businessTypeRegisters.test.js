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
  registerNamesForBusinessType,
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
  // Two failure modes in opposite directions: "photorealistic and professionally
  // lit" gave a stock person at a laptop, and banning photorealism swung the output
  // all the way to a cartoon desk scene. Both have to be ruled out — but NOT by
  // naming them. The list of negations ("no cartoon... no generic person at a
  // laptop") shipped and the ad it produced was a person at a laptop, because a
  // named exclusion is still a named thing to a diffusion model. Google's and Fal's
  // prompting guides both say to describe the frame instead. So the positive spec is
  // the whole mechanism, and these tests hold it to that.
  it("says what to shoot rather than naming the failure modes", () => {
    expect(CRAFT_BY_TYPE.saas).toMatch(/sharp type/i);
    for (const summoned of [/person at a laptop/i, /smiling team/i, /no cartoon/i, /isometric/i]) {
      expect(CRAFT_BY_TYPE.saas).not.toMatch(summoned);
    }
  });

  it("rules out illustration by naming the treatment, not by banning drawings", () => {
    // ⚠️ THIS USED TO REQUIRE "an actual screen, laptop or phone", which did keep
    // painted scenes out — and also decided the SUBJECT of every software ad ever
    // made here. Dogfooded across four sets on 2026-08-14: a laptop in all of them,
    // whatever the angle argued. The subject moved to the art director; the anti-
    // cartoon job stays, carried by the treatment instead of by a prop.
    expect(CRAFT_BY_TYPE.saas).toMatch(/photographed rather than drawn/i);
    expect(CRAFT_BY_TYPE.saas).not.toMatch(/laptop/i);
    // ⚠️ SCOPED TO PHYSICAL THINGS 2026-08-15. Unqualified, it also told the model to
    // photograph DIGITAL output, and "the output" register names a report and an
    // invoice — so twice out of two runs Blot's ad was a printed sheet on a desk.
    // Blot ships campaigns, not printouts.
    expect(CRAFT_BY_TYPE.saas).toMatch(/physical things are photographed/i);
    expect(CRAFT_BY_TYPE.saas).toMatch(/output stays onscreen/i);
  });

  // ⚠️ THE SUBJECT IS THE ART DIRECTOR'S, and the craft line must not take it back.
  // It offers the options and hands over the decision rather than naming one.
  it("leaves WHAT the ad shows to the art director", () => {
    expect(CRAFT_BY_TYPE.saas).toMatch(/your call/i);
    expect(CRAFT_BY_TYPE.saas).toMatch(/decided from the angle/i);
    // Non-screen answers are named as first-class, so they are reachable at all.
    for (const option of [/the outcome/i, /a document/i, /type alone/i]) {
      expect(CRAFT_BY_TYPE.saas).toMatch(option);
    }
  });

  it("puts a legibility floor under whatever carries the text, without demanding a screen", () => {
    expect(CRAFT_BY_TYPE.saas).toMatch(/read on a phone/i);
    // ⚠️ THE FLOOR USED TO SAY "an interface shown is ONE area, readable on a phone",
    // so it bound interfaces and nothing else — and a printed sheet is not an
    // interface, which is how one came back at a steep angle with body copy no feed
    // would survive. It now binds whatever carries the text, screen or paper or sign.
    expect(CRAFT_BY_TYPE.saas).toMatch(/whatever carries text/i);
    // Perspective is where size won is given straight back.
    expect(CRAFT_BY_TYPE.saas).toMatch(/faces the reader/i);
    // Still CONDITIONAL: it must not turn into an order to show an interface.
    expect(CRAFT_BY_TYPE.saas).not.toMatch(/show an interface/i);
    // The old contradiction: this same string used to demand legibility while the
    // frame-exclusions block ordered any busy screen out of focus.
    expect(CRAFT_BY_TYPE.saas).not.toMatch(/out of focus/i);
  });

  it("keeps photography as the default where there IS something real to shoot", () => {
    expect(CRAFT_BY_TYPE.ecommerce).toMatch(/photorealistic/i);
    expect(CRAFT_BY_TYPE.local_service).toMatch(/photorealistic/i);
  });

  it("keeps every craft floor short enough to leave the scene room", () => {
    // The SaaS floor was 123 words on its own — half the constant scaffolding in the
    // whole prompt, for one business type.
    for (const [type, text] of Object.entries(CRAFT_BY_TYPE)) {
      expect(text.trim().split(/\s+/).length, type).toBeLessThan(60);
    }
  });
});

describe("register names", () => {
  it("is names only, with the packshot dropped, for every business type", () => {
    for (const type of ["ecommerce", "saas", "app", "local_service"]) {
      const names = registerNamesForBusinessType(type);
      expect(names.length).toBeGreaterThanOrEqual(4);
      for (const n of names) {
        expect(n).not.toContain(" - ");
        expect(n.startsWith("studio packshot")).toBe(false);
      }
    }
  });

  it("gives software a genuinely different vocabulary from physical goods", () => {
    const saas = registerNamesForBusinessType("saas");
    const ecom = registerNamesForBusinessType("ecommerce");
    expect(saas).toContain("interface hero");
    expect(saas).not.toContain("problem moment");
    expect(ecom).toContain("problem moment");
    // No overlap at all: the two menus share no shot name, which is what makes the
    // rotation's business type load-bearing rather than cosmetic.
    expect(saas.filter((n) => ecom.includes(n))).toEqual([]);
  });

  it("falls back to ecommerce for an unknown type", () => {
    expect(registerNamesForBusinessType("nonsense")).toEqual(registerNamesForBusinessType("ecommerce"));
  });
});
