import { describe, it, expect } from "vitest";
import { subjectKey, deriveSubject } from "../researchSubject";

describe("subjectKey — what stacks two runs into one thread", () => {
  it("ignores word order, because the Ad Library does", () => {
    // Matching there is unordered, so these are one search returning one set.
    // Keying them apart would split a thread and silently lose the diff.
    expect(subjectKey("dog cooling mat")).toBe(subjectKey("cooling mat dog"));
  });

  it("ignores casing and punctuation", () => {
    expect(subjectKey("Rhykin Pet Co.")).toBe(subjectKey("rhykin pet co"));
    expect(subjectKey("  washable   pee-pads ")).toBe(subjectKey("Washable Pee Pads"));
  });

  it("keeps genuinely different subjects apart", () => {
    expect(subjectKey("cooling mats")).not.toBe(subjectKey("elevated beds"));
  });

  it("survives empty and nullish input without throwing", () => {
    expect(subjectKey(null)).toBe("");
    expect(subjectKey(undefined)).toBe("");
    expect(subjectKey("")).toBe("");
  });
});

describe("deriveSubject — the label a run carries", () => {
  it("named competitors win over the product", () => {
    // Filing "Rhykin, PuppyPad" under the product would describe something the
    // owner did not ask for, and stack it into the wrong thread.
    const subject = deriveSubject({
      named: [{ page_name: "Rhykin Pet Co" }, { page_name: "PuppyPad" }],
      productTitle: "Cooling Mat",
      businessName: "Lolliday",
    });
    expect(subject).toBe("Rhykin Pet Co, PuppyPad");
  });

  it("accepts bare strings as well as resolved advertisers", () => {
    expect(deriveSubject({ named: ["Rhykin Pet Co"] })).toBe("Rhykin Pet Co");
  });

  it("falls back to the product when no competitor was named", () => {
    expect(deriveSubject({ productTitle: "Cooling Mat", businessName: "Lolliday" }))
      .toBe("Cooling Mat");
  });

  it("falls back to the business when there is no product either", () => {
    expect(deriveSubject({ businessName: "Lolliday" })).toBe("Lolliday market");
  });

  it("never returns an empty label", () => {
    expect(deriveSubject({})).toBe("Competitor research");
    expect(deriveSubject()).toBe("Competitor research");
  });

  it("ignores blank names rather than producing stray commas", () => {
    expect(deriveSubject({ named: [{ page_name: "  " }, { page_name: "PuppyPad" }] }))
      .toBe("PuppyPad");
  });
});
