/**
 * One definition of a professional page read, shared by every surface that opens a page.
 *
 * The bug this closes: each surface had grown its own idea of what a page defect is, so the same
 * URL could come back "fine" from the pre-launch check and carry five problems from chat. Same
 * standard everywhere now; only the situation and the available context differ.
 */
import { describe, it, expect } from "vitest";
import {
  buildPageAnalysisBrief,
  buildCampaignContextBlock,
  buildPageModelText,
  buildPageModelContent,
  PAGE_SITUATIONS,
} from "../pageAnalysisBrief";

const brief = (over = {}) => buildPageAnalysisBrief({ situation: PAGE_SITUATIONS.OWNER_ASKED, ...over });

describe("the standard every surface reads against", () => {
  it("covers all six things that decide whether paid traffic converts", () => {
    const b = brief();
    for (const heading of ["MATCH", "THE OFFER", "THE ACTION", "TRUST", "FRICTION", "BLOCKERS"]) {
      expect(b).toContain(heading);
    }
  });

  it("insists on a concrete fix and permits finding nothing", () => {
    const b = brief();
    expect(b).toMatch(/needs the concrete fix/i);
    expect(b).toMatch(/Finding NOTHING is a real and common answer/i);
  });

  it("bans inventing anything the page doesn't show", () => {
    expect(brief()).toMatch(/Never invent a price, a claim, a review/i);
  });

  it("says the owner makes the change, since Blot cannot edit their page", () => {
    expect(brief()).toMatch(/owner makes the change/i);
  });
});

describe("the action check follows the objective", () => {
  it("looks for a form on a leads campaign, not a price", () => {
    const b = brief({ campaign: { objective: "LEADS" } });
    expect(b).toMatch(/a form, or an obvious way to enquire/i);
    expect(b).not.toMatch(/a price and an obvious way to buy/i);
  });

  it("looks for a price and a way to buy on sales", () => {
    expect(brief({ campaign: { objective: "SALES" } })).toMatch(/a price and an obvious way to buy/i);
  });

  it("accepts the Meta-style objective too, since callers carry both forms", () => {
    expect(brief({ campaign: { objective: "OUTCOME_LEADS" } })).toMatch(/a form, or an obvious way/i);
  });

  it("falls back to a generic next step when the objective is unknown", () => {
    expect(brief()).toMatch(/one obvious next step/i);
  });
});

describe("the situation changes the framing, never the depth", () => {
  it("pre-launch leads on what would waste the budget, and that fixes are free now", () => {
    const b = brief({ situation: PAGE_SITUATIONS.PRE_LAUNCH });
    expect(b).toMatch(/Nothing has been spent yet/i);
    expect(b).toMatch(/free right now/i);
  });

  it("diagnosing ties the read to the measured leak", () => {
    const b = brief({ situation: PAGE_SITUATIONS.DIAGNOSING, leakNote: "add-to-carts 60% below benchmark" });
    expect(b).toMatch(/already spent money/i);
    expect(b).toContain("add-to-carts 60% below benchmark");
  });

  it("keeps the same six checks in every situation", () => {
    const shared = (s) => buildPageAnalysisBrief({ situation: s }).match(/^\d\. [A-Z ]+\./gm) || [];
    expect(shared(PAGE_SITUATIONS.PRE_LAUNCH)).toEqual(shared(PAGE_SITUATIONS.DIAGNOSING));
    expect(shared(PAGE_SITUATIONS.DIAGNOSING)).toEqual(shared(PAGE_SITUATIONS.OWNER_ASKED));
  });
});

describe("partial captures are declared, so nothing is called missing unseen", () => {
  it("warns when only part of the page was shown", () => {
    expect(brief({ partialView: true })).toMatch(/never call something missing when you were not shown/i);
  });

  it("says nothing about partial views on a full capture", () => {
    expect(brief({ partialView: false })).not.toMatch(/only PART of this page/i);
  });
});

describe("campaign context, which makes the MATCH check possible at all", () => {
  it("renders what the ads sell and flags a mismatch as the costly finding", () => {
    const block = buildCampaignContextBlock({ selling: "Glow Serum", price: "$48.00", objective: "SALES" });
    expect(block).toContain("Glow Serum");
    expect(block).toContain("$48.00");
    expect(block).toMatch(/usually the most expensive one/i);
  });

  it("is empty when nothing is known, rather than asserting an empty campaign", () => {
    expect(buildCampaignContextBlock(null)).toBe("");
    expect(buildCampaignContextBlock({})).toBe("");
    expect(buildCampaignContextBlock({ selling: null, price: null })).toBe("");
  });
});

describe("the payload handed to a chat model", () => {
  const page = {
    intro: "Web page the owner asked you to look at (https://shop.com).",
    situation: PAGE_SITUATIONS.OWNER_ASKED,
    tiles: [new Uint8Array([1]), new Uint8Array([2])],
    markdown: "Glow Serum, $48",
  };

  it("carries the intro, the standard and the page text", () => {
    const text = buildPageModelText(page);
    expect(text).toContain("https://shop.com");
    expect(text).toContain("MATCH");
    expect(text).toContain("Glow Serum, $48");
    expect(text).toMatch(/2 top-to-bottom sections/);
  });

  it("tells the model not to judge layout when no screenshot came back", () => {
    const text = buildPageModelText({ ...page, tiles: [] });
    expect(text).toMatch(/no claims about layout/i);
  });

  it("attaches each section as an image part after the text", () => {
    const content = buildPageModelContent("hello", page.tiles);
    expect(content.type).toBe("content");
    expect(content.value[0].type).toBe("text");
    const media = content.value.filter((p) => p.type === "media");
    expect(media).toHaveLength(2);
    expect(media[0].mediaType).toBe("image/jpeg");
    expect(typeof media[0].data).toBe("string"); // base64
  });

  it("caps the sections it sends", () => {
    const many = Array.from({ length: 12 }, (_, i) => new Uint8Array([i]));
    expect(buildPageModelContent("hi", many).value.filter((p) => p.type === "media")).toHaveLength(6);
  });
});

describe("what Blot says when it does NOT know the product", () => {
  it("refuses to treat a price read off the page as a verified match", () => {
    const b = brief({ campaign: null });
    expect(b).toMatch(/YOU CANNOT CHECK THIS/);
    expect(b).toMatch(/proves only that the page has a price/i);
  });

  it("tells it to close by naming what went unchecked, and how to fix that", () => {
    const b = brief({ campaign: null });
    expect(b).toMatch(/couldn't check that it matches/i);
    expect(b).toMatch(/naming the product lets you check it/i);
  });

  it("skips that line for a homepage, which isn't selling one thing", () => {
    expect(brief({ campaign: null })).toMatch(/Skip that line for a homepage/i);
  });

  it("switches to the real MATCH check the moment context exists", () => {
    const b = brief({ campaign: { selling: "Glow Serum", price: "$48.00" } });
    expect(b).not.toMatch(/YOU CANNOT CHECK THIS/);
    expect(b).toMatch(/the same product, the same offer/i);
  });

  it("treats an all-empty campaign object as no context", () => {
    expect(brief({ campaign: { selling: null, price: null } })).toMatch(/YOU CANNOT CHECK THIS/);
  });
});
