/**
 * The brief a SaaS company gets must not be the brief a pet-bed company gets.
 *
 * One register menu — written entirely around physical goods, down to examples
 * like "going into the wash" and "folding down" — used to steer EVERY ad. Handed
 * that, a software ad has nowhere to go, so it resolved the only way it could: a
 * photorealistic person looking stressed at a laptop, on every ad, whatever the
 * angle said. The craft floor made it worse by hardcoding "Photorealistic and
 * professionally lit", which is the instruction that produced the stock photo.
 */

import { describe, it, expect } from "vitest";
import { buildArtDirectorPrompt } from "../buildArtDirectorPrompt";

const base = {
  angle: { label: "Launch in minutes", hook: "Stop waiting on the agency" },
  headline: "Launch in 60 seconds",
};

const briefFor = (industry, hasProductPhoto = true) =>
  buildArtDirectorPrompt({ ...base, business: { industry }, hasProductPhoto });

describe("the register menu follows what the company sells", () => {
  it("offers a SaaS company the interface, not a packshot", () => {
    const brief = briefFor("B2B SaaS analytics platform");
    expect(brief).toContain("interface hero");
    expect(brief).toContain("annotated screen");
    expect(brief).not.toContain("studio packshot");
    expect(brief).not.toContain("going into the wash");
  });

  it("leaves an ecommerce brand exactly as it was", () => {
    const brief = briefFor("Pet supplies ecommerce");
    expect(brief).toContain("studio packshot");
    expect(brief).toContain("in-situ");
    expect(brief).not.toContain("interface hero");
  });

  it("gives a local service the real place and the real person", () => {
    const brief = briefFor("Barber shop");
    expect(brief).toContain("the work being done");
    expect(brief).toContain("the person");
    expect(brief).not.toContain("interface hero");
  });

  it("gives an app the phone, at a readable size", () => {
    const brief = briefFor("Mobile fitness app");
    expect(brief).toContain("phone in frame");
    expect(brief).toContain("screen sequence");
  });

  it("does not hand the ecommerce menu to a business with nothing to photograph", () => {
    // The menu asks for an object that does not exist, which is precisely how
    // every productless ad ended up as the same generic scene.
    const brief = briefFor("", false);
    expect(brief).toContain("interface hero");
    expect(brief).not.toContain("studio packshot");
  });

  it("keeps today's behavior for an unknown business that HAS a photo", () => {
    expect(briefFor("", true)).toContain("studio packshot");
  });
});

describe("the two briefs are genuinely different", () => {
  it("a SaaS brief and an ecommerce brief do not match", () => {
    expect(briefFor("B2B SaaS platform")).not.toEqual(briefFor("Pet supplies ecommerce"));
  });
});
