import { describe, it, expect } from "vitest";
import { borrowedProof, proofNumbers, productLineWords } from "../borrowedProof";

// UNREAL's record, as production read it on 2026-10-10.
const research = (title = "Dark Chocolate Peanut Butter Cups - Seasonal Box") => ({
  sections: {
    product: { title },
    facts: {
      proof: [
        "Halloween Dark Chocolate Variety Pack has 104 reviews averaging 4.8 stars; 89 are 5-star.",
        "Dark Chocolate Caramel Peanut Nougat Bars value bag has 646 reviews; Dark Chocolate Peanut Butter Cups value bags has 584 reviews.",
      ],
      detail: ["Dark Chocolate Peanut Butter Cup (serving): 80 calories. 36% less sugar than leading brand."],
    },
  },
});
const name = (i) => `Ad ${i + 1}`;
const check = (item, r = research()) => borrowedProof([item], r, name);

describe("a rating or review count belongs to the product the ad sells", () => {
  it("reads the proof numbers an ad gives", () => {
    expect(proofNumbers("584 reviews")).toEqual(["584"]);
    expect(proofNumbers("4.8 stars from 1,204 verified reviews")).toEqual(expect.arrayContaining(["4.8", "1204"]));
    expect(proofNumbers("Rated 4.9")).toEqual(["4.9"]);
    expect(proofNumbers("36% less sugar")).toEqual([]);
  });

  it("names a product line without its pack words", () => {
    expect(productLineWords("Dark Chocolate Peanut Butter Cups - Seasonal Box")).toEqual(["dark", "chocolate", "peanut", "butter", "cup"]);
  });

  it("sends back a rating the record gives another product", () => {
    const faults = check({ hook: "One bite and WOW.", picture: "Five stars and 4.8 stars beneath the quote." });
    expect(faults).toHaveLength(1);
    expect(faults[0]).toContain("Variety Pack");
  });

  it("keeps a count the record gives this product line, and one nobody claims", () => {
    expect(check({ hook: "584 reviews" })).toEqual([]);
    expect(check({ hook: "One bite and WOW." })).toEqual([]);
  });

  // Production 2026-10-10: sent back as "another product's", which cost a whole rewrite.
  it("reads the scale as no claim, and a plural title as the same product line", () => {
    expect(proofNumbers("89 OF 104 GAVE IT 5 STARS")).toEqual([]);
    expect(proofNumbers("4.8 out of 5")).toEqual(["4.8"]);
    expect(check({ hook: "89 of 104 reviewers. 4.8 stars." }, research("Halloween Dark Chocolate Variety Packs"))).toEqual([]);
  });

  it("checks nothing with no product in scope", () => {
    expect(check({ hook: "4.8 stars" }, { sections: { facts: research().sections.facts } })).toEqual([]);
  });
});
