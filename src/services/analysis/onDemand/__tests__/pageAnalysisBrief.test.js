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
import { PAGE_SECTION_CAP } from "../imageBytes";

const brief = (over = {}) => buildPageAnalysisBrief({ situation: PAGE_SITUATIONS.OWNER_ASKED, ...over });

describe("the standard every surface reads against", () => {
  // It used to walk the model through the six things a media buyer checks. That is a step list
  // for a model that already knows the job, and step lists cost output quality. What has to
  // survive is the FRAME (who you are, what the question is) and the facts it can't derive.
  it("states the job and leaves the method to the model", () => {
    const b = brief();
    expect(b).toMatch(/senior media buyer/i);
    expect(b).toMatch(/turn a paid, cold visitor into a customer/i);
    expect(b).toMatch(/what would you change first/i);
    // No numbered checklist to work through.
    expect(b).not.toMatch(/work through each/i);
    expect(b).not.toMatch(/^\d\. (MATCH|THE OFFER|TRUST)/m);
  });

  it("stays under 400 words, so the facts aren't buried in method", () => {
    expect(brief().split(/\s+/).length).toBeLessThan(400);
  });

  it("insists on a concrete fix and permits finding nothing", () => {
    const b = brief();
    expect(b).toMatch(/specific change, not the direction/i);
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
    // …and says nothing at all when there is no objective. "Converting means one obvious next
    // step" is a sentence that costs tokens and tells the model nothing it didn't know.
    expect(brief()).not.toMatch(/Converting on this page means/i);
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

  // An objective is not a briefing. Printing "WHAT THESE ADS SELL AND PROMISE" over
  // {"objective":"SALES"} told the model it had been told what the ads sell, when it hadn't.
  it("is empty for an objective on its own, which says nothing about what the ads sell", () => {
    expect(buildCampaignContextBlock({ objective: "SALES" })).toBe("");
  });

  it("says the ad promise is the exact sentence the page has to deliver on", () => {
    const block = buildCampaignContextBlock({ selling: "Glow Serum", ad_promise: "20% off your first order" });
    expect(block).toContain("20% off your first order");
    expect(block).toMatch(/THAT specific sentence/i);
  });

  it("names the owner's records as the source, so the page can't be its own evidence", () => {
    expect(buildCampaignContextBlock({ selling: "Glow Serum" })).toMatch(/not from the page/i);
  });
});

describe("the payload handed to a chat model", () => {
  const mobileTiles = [new Uint8Array([1]), new Uint8Array([2])];
  const page = {
    intro: "Web page the owner asked you to look at (https://shop.com).",
    situation: PAGE_SITUATIONS.OWNER_ASKED,
    viewports: { mobile: { tiles: mobileTiles, tiles_truncated: false } },
    markdown: "Glow Serum, $48",
  };

  it("carries the intro, the standard and the page text", () => {
    const text = buildPageModelText(page);
    expect(text).toContain("https://shop.com");
    expect(text).toMatch(/senior media buyer/i); // the shared standard is in there
    expect(text).toContain("Glow Serum, $48");
    expect(text).toMatch(/2 top-to-bottom sections/);
  });

  it("tells the model not to judge layout when no screenshot came back", () => {
    const text = buildPageModelText({ ...page, viewports: {} });
    expect(text).toMatch(/no claims about layout/i);
  });

  it("attaches each section as an image part after the text", () => {
    const content = buildPageModelContent("hello", page.viewports);
    expect(content.type).toBe("content");
    expect(content.value[0].type).toBe("text");
    const media = content.value.filter((p) => p.type === "media");
    expect(media).toHaveLength(2);
    expect(media[0].mediaType).toBe("image/jpeg");
    expect(typeof media[0].data).toBe("string"); // base64
  });

  it("caps the sections it sends", () => {
    const many = Array.from({ length: 12 }, (_, i) => new Uint8Array([i]));
    const content = buildPageModelContent("hi", { mobile: { tiles: many } });
    expect(content.value.filter((p) => p.type === "media")).toHaveLength(PAGE_SECTION_CAP);
  });

  // Live on nomohaus.com the scraper cleared a cookie banner and left a "Get 10% off" popup
  // sitting on the hero. The cookie branch says "don't spend a finding on it", which reads as a
  // ruling on the popup Blot can plainly see unless the note scopes itself to what was removed.
  describe("the dismissed overlay is not the only overlay", () => {
    it("scopes the cookie exemption to the one that was taken away", () => {
      const text = buildPageModelText({ ...page, dismissed: ["removed:csm-cookie-consent"] });
      expect(text).toMatch(/cookie or consent notice/i);
      expect(text).toMatch(/only the overlay that was REMOVED/i);
      expect(text).toMatch(/still visible in the screenshots is a different one/i);
    });

    it("weighs a discount capture instead of excusing it", () => {
      const text = buildPageModelText({ ...page, dismissed: ["removed:klaviyo-popup"] });
      expect(text).toMatch(/email or discount capture/i);
      expect(text).not.toMatch(/do NOT spend a finding/);
    });

    it("says nothing when the page came back uncovered", () => {
      expect(buildPageModelText(page)).not.toMatch(/NOTE ON WHAT YOU ARE SEEING/);
    });
  });

  // Two runs of sections arriving as one undifferentiated pile is how a section number stops
  // meaning anything: "section 2" is a different part of the page on each device.
  describe("both devices in one payload", () => {
    const both = {
      mobile: { tiles: [new Uint8Array([1]), new Uint8Array([2])], tiles_truncated: false },
      desktop: { tiles: [new Uint8Array([3])], tiles_truncated: false },
    };

    it("labels every image with its device and number", () => {
      const labels = buildPageModelContent("hi", both).value.filter((p) => p.type === "text").map((p) => p.text);
      expect(labels).toContain("PHONE section 1 of 2:");
      expect(labels).toContain("PHONE section 2 of 2:");
      expect(labels).toContain("DESKTOP section 1 of 1:");
    });

    it("puts the phone first, because that is where the clicks land", () => {
      const parts = buildPageModelContent("hi", both).value;
      const first = parts.findIndex((p) => p.text === "PHONE section 1 of 2:");
      const desk = parts.findIndex((p) => p.text === "DESKTOP section 1 of 1:");
      expect(first).toBeLessThan(desk);
    });

    it("tells the model both are attached and that numbering restarts", () => {
      const text = buildPageModelText({ ...page, viewports: both });
      expect(text).toMatch(/ON A PHONE/);
      expect(text).toMatch(/ON A DESKTOP/);
      expect(text).toMatch(/Read both/i);
    });
  });
});

describe("what Blot says when it does NOT know the product", () => {
  it("refuses to treat a price read off the page as a verified match", () => {
    const b = brief({ campaign: null });
    expect(b).toMatch(/have NOT been told what these ads sell/i);
    expect(b).toMatch(/proves only that the page has a price/i);
  });

  it("tells it to close by naming what went unchecked, and how to fix that", () => {
    const b = brief({ campaign: null });
    expect(b).toMatch(/couldn't check the match/i);
    expect(b).toMatch(/naming the product would let you/i);
  });

  it("skips that line for a homepage, which isn't selling one thing", () => {
    expect(brief({ campaign: null })).toMatch(/plainly sells one specific thing/i);
  });

  it("switches to the real MATCH check the moment context exists", () => {
    const b = brief({ campaign: { selling: "Glow Serum", price: "$48.00" } });
    expect(b).not.toMatch(/have NOT been told what these ads sell/i);
    expect(b).toMatch(/the same product, the same offer, the same price/i);
  });

  it("treats an all-empty campaign object as no context", () => {
    expect(brief({ campaign: { selling: null, price: null } })).toMatch(/have NOT been told what these ads sell/i);
  });

  // The regression this pins: inspect_landing_page passed { objective } and nothing else, which
  // flipped MATCH on. The model was then asked whether the page matched the ad while holding no
  // description of the ad, so it answered from the page — which only proves the page agrees with
  // itself. An objective is not grounding.
  it("does NOT accept an objective as grounding for the match check", () => {
    expect(brief({ campaign: { objective: "SALES" } })).toMatch(/have NOT been told what these ads sell/i);
  });

  it("accepts the ad's own promise as grounding, even with no product record", () => {
    const b = brief({ campaign: { objective: "SALES", ad_promise: "Free UK delivery on the Glow Serum" } });
    expect(b).not.toMatch(/have NOT been told what these ads sell/i);
  });
});

// The analyzer holds the product, the plan AND the ad creatives, but they reach the model through
// its own fact sheet rather than a `campaign` argument. Without an escape hatch the shared brief
// told the best-informed reader in the product that it knew nothing.
describe("contextNote — for callers whose grounding arrives by another route", () => {
  it("turns the match check on and says where to find the context", () => {
    const b = brief({ contextNote: "You already hold the `## PRODUCT` block and the ad creatives." });
    expect(b).not.toMatch(/have NOT been told what these ads sell/i);
    expect(b).toContain("`## PRODUCT` block");
  });
});

describe("structuredOutput — instructions that only make sense in prose", () => {
  it("drops the end-of-reply line when the caller wants JSON", () => {
    const b = brief({ campaign: null, structuredOutput: true });
    expect(b).toMatch(/have NOT been told what these ads sell/i); // the check is still honestly off
    expect(b).not.toMatch(/end with one short line/i); // but there is no reply to end
  });

  it("keeps it for a caller writing to a person", () => {
    expect(brief({ campaign: null, structuredOutput: false })).toMatch(/end with one short line/i);
  });
});

// What Blot managed to photograph is a FACT about the input. Which device matters more is a
// judgment, and the model makes it better with the page in front of it than a prompt can in
// advance — so the 90 words that ranked phone above desktop are gone.
describe("the page is judged on the devices it was captured on", () => {
  it("names the device it was shown, and where section 1 is", () => {
    const b = brief({ viewports: ["mobile"] });
    expect(b).toMatch(/ON A PHONE/);
    expect(b).toMatch(/before scrolling/i);
  });

  it("reads both devices without ranking them", () => {
    const b = brief({ viewports: ["mobile", "desktop"] });
    expect(b).toMatch(/ON A PHONE and once ON A DESKTOP/);
    expect(b).toMatch(/Read both/i);
    expect(b).not.toMatch(/WEIGH THE PHONE HEAVIER/);
    expect(b).not.toMatch(/rank a phone problem above/i);
  });

  // Same finding on both devices is one finding, not two.
  it("asks it not to report the same thing twice", () => {
    expect(brief({ viewports: ["mobile", "desktop"] })).toMatch(/true of both, say it once/i);
  });

  it("makes no layout claim at all when there is no screenshot", () => {
    const b = brief({ hasVision: false, viewports: ["mobile", "desktop"] });
    expect(b).toMatch(/TEXT ONLY/);
    expect(b).toMatch(/Say nothing about layout/i);
    expect(b).not.toMatch(/ON A PHONE/);
  });
});

// A pinned popup is painted into every slice of a scroll-and-stitch capture. Read literally that
// is a popup covering all eight screens, which is how one arrival popup on nomohaus.com became
// "it reappears in sections 2 through 8, it keeps coming back over the reviews and the FAQ."
// Both caught live on nomohaus.com. Blot quoted an FAQ as "Will my dog confuse it for a rug?"
// when the page says "Will my dog think it's a rug and pee on other rugs?", and it read the $99
// "Buy 3 - Daily Rotation" price off the page and reported it back as "your AOV of $99", then
// used that as evidence the bundle upsell was working.
describe("what is on the page is not a business result", () => {
  it("wants quotes verbatim or not in quote marks", () => {
    expect(brief()).toMatch(/quote word for word or skip the quote marks/i);
  });

  it("names the price-to-AOV slip, since the model reaches for it unprompted", () => {
    const b = brief();
    expect(b).toMatch(/A price is what they charge, never a result/i);
    expect(b).toMatch(/bundle price is not their average order value/i);
  });

  // Text-only reads invent numbers just as happily as vision reads do.
  it("holds with no screenshot", () => {
    expect(brief({ hasVision: false })).toMatch(/average order value/i);
  });
});

describe("a pinned overlay is one overlay, not one per section", () => {
  it("explains the repeat before the model has to guess at it", () => {
    const b = brief({ viewports: ["mobile"] });
    expect(b).toMatch(/repeats in every section because of how the page was photographed/i);
    expect(b).toMatch(/ONE thing a visitor meets/);
    expect(b).toMatch(/never say it comes back after they close it/i);
  });

  it("says it on every captured device, not just the single-viewport case", () => {
    expect(brief({ viewports: ["mobile", "desktop"] })).toMatch(/pinned to the screen/i);
  });

  // Nothing was photographed, so there are no slices and no repeat to explain.
  it("stays quiet when there is nothing to look at", () => {
    expect(brief({ hasVision: false })).not.toMatch(/pinned to the screen/i);
  });
});

// Section numbers are scaffolding for the model. The owner has never seen one and cannot act on
// "section 4", so it names a place only Blot can find.
describe("section numbers stay on Blot's side of the wall", () => {
  it("asks for places the owner would recognise", () => {
    const b = brief({ viewports: ["mobile"] });
    expect(b).toMatch(/Never cite a section number back to them/i);
    expect(b).toMatch(/next to the buy box/i);
  });

  it("has nothing to say about sections when it never saw the page", () => {
    expect(brief({ hasVision: false })).not.toMatch(/Never cite a section number/i);
  });
});
