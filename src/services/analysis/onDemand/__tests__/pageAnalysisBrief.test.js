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
  buildBusinessContextBlock,
  buildPageModelContent,
  buildPageUserContent,
  clampSentence,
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

  /**
   * The budget guards against METHOD creeping back in — step lists the model does not need. It is
   * not a freeze on FACTS, which are the thing this brief exists to carry.
   *
   * Raised twice on 2026-08-27, 400 → 480 → 500, for three additions. Every one is a fact or a
   * guard, and every one fixes a failure seen in production on blot.dev:
   *   - which platform the traffic is (the read borrowed Google's Quality Score to explain a Meta cost)
   *   - never invent a technical detail (it prescribed AVIF over WebP, having been told neither)
   *   - never invent a RATE ("roughly 1 in 3 cold visitors bounces" — we hold no analytics at all)
   * Paid for by trimming the capture line, the owner-asked framing, and the sticky-overlay note.
   *
   * A fourth landed 2026-08-28 at no cost to the ceiling: that Meta traffic arrives overwhelmingly on
   * phones. Live on nomohaus.com a desktop-only finding ranked third of four in a report for a Meta
   * sales campaign — not a wrong observation, a mis-weighted one, because nothing told the model where
   * the traffic lands and a screenshot cannot show it. Note what was NOT restored: the 90 words that
   * ranked phone above desktop. The fact was missing; the ranking rule was correctly deleted.
   *
   * It paid for itself out of two genuine redundancies, which is the move to try before touching this
   * number: the clause spelling out what the device mix IMPLIES (the model derives that), and an
   * opening that told a senior media buyer to judge like someone spending their own money.
   *
   * ⚠️ THE TEST BELOW IS A RATCHET, NOT A TARGET. Before raising it again, check what you are adding
   * is a FACT THE MODEL CANNOT DERIVE from the page in front of it. If it is a step, a checklist, or
   * a way of working, cut it instead — that is the thing this number exists to keep out, and the
   * reason the brief was rewritten from 600 words in the first place.
   */
  it("stays under 500 words, so the facts aren't buried in method", () => {
    expect(brief().split(/\s+/).length).toBeLessThan(500);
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

/**
 * ⚠️ THE OBJECTIVE IS A FACT, NOT AN ANSWER, AND IT USED TO BE BOTH. A lookup table turned LEADS
 * into "look for a form, or an obvious way to enquire or book" and SALES into "look for a price and
 * an obvious way to buy" — us deciding what converting means from a Meta setting.
 *
 * It was wrong in both directions. Most local-service conversions are PHONE CALLS, and the table
 * only ever mentioned a form, so a plumber's page could pass with an unclickable number. And a SaaS
 * free trial running a SALES campaign got told to put its monthly price on the first screen, which
 * is right for a checkout and reliably lowers signups on a trial page.
 *
 * What Meta optimizes for is worth stating. What it implies about THIS page is the model's call.
 */
describe("the objective is stated, not interpreted", () => {
  it("says what the campaign optimizes for and stops there", () => {
    const b = brief({ campaign: { objective: "LEADS" } });
    expect(b).toMatch(/optimizes for LEADS/);
    expect(b).not.toMatch(/a form, or an obvious way to enquire/i);
  });

  it("normalizes Meta's own spelling, since callers carry both forms", () => {
    expect(brief({ campaign: { objective: "OUTCOME_LEADS" } })).toMatch(/optimizes for LEADS/);
  });

  it("prescribes nothing for a sales campaign either", () => {
    const b = brief({ campaign: { objective: "SALES" } });
    expect(b).toMatch(/optimizes for SALES/);
    expect(b).not.toMatch(/a price and an obvious way to buy/i);
  });

  // A sentence that says "converting means one obvious next step" costs tokens and tells the model
  // nothing it did not already know.
  it("says nothing at all when no objective was given", () => {
    expect(brief()).not.toMatch(/optimizes for/i);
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
    const block = buildCampaignContextBlock({ selling: "Glow Serum", price: "$48.00", ad_promise: "20% off", objective: "SALES" });
    expect(block).toContain("Glow Serum");
    expect(block).toContain("$48.00");
    expect(block).toMatch(/usually the most expensive one/i);
  });

  /**
   * ⚠️ THE BLOCK CLAIMED TO BE AD COPY WHEN IT USUALLY IS NOT, AND THE READ REPEATED THE CLAIM. The
   * Landing Page panel sends a PRODUCT RECORD — a title, a type and a price picked from a dropdown.
   * No ad is fetched and none is read. Headed "WHAT THESE ADS SELL AND PROMISE" anyway, Blot wrote
   * "nearly triple what the ad promised" and "the $37 price matches the ad exactly" on nomohaus.com,
   * having never seen an ad. The observation was right; the attribution was invented, which is the
   * worse half — and if their real ad promotes the bundle, the finding is backwards.
   */
  it("does not call a product record an advertisement", () => {
    const block = buildCampaignContextBlock({ selling: "Glow Serum", price: "$48.00" });
    expect(block).toMatch(/OWN RECORD/);
    expect(block).not.toMatch(/WHAT THESE ADS SELL/);
    expect(block).toMatch(/no ad was read/i);
    expect(block).toMatch(/never say what their ad promises/i);
  });

  /** `ad_promise` is the tell: only the analyzer resolves a live creative and fills it. */
  it("calls it ad copy only when there is actual ad copy", () => {
    expect(buildCampaignContextBlock({ selling: "X", ad_promise: "20% off" })).toMatch(/WHAT THESE ADS SELL/);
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
    expect(buildCampaignContextBlock({ selling: "Glow Serum" })).toMatch(/OWNER'S OWN RECORD/i);
    expect(buildCampaignContextBlock({ selling: "Glow Serum" })).toMatch(/catalog row/i);
    expect(buildCampaignContextBlock({ selling: "Glow Serum", ad_promise: "x" })).toMatch(/their live ad copy/i);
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

  /**
   * ⚠️ THE HALF OF A SPEED FINDING THE OWNER CAN ACT ON. Google's audits name files inside a theme
   * bundle nobody on Shopify can open; the apps someone installed are the part they can switch off,
   * and the read had no idea which apps were on the page. It is a FACT block for the same reason the
   * product and the ad copy are: the model weighs it, nothing here tells it what to conclude.
   */
  it("hands over who else loads code on the page", () => {
    const text = buildPageModelText({ ...page, thirdParty: ["klaviyo.com", "junip.co"] });
    expect(text).toContain("klaviyo.com, junip.co");
    expect(text).toMatch(/THIRD-PARTY CODE ON THE PAGE/);
  });

  it("says nothing at all when the markup named nobody", () => {
    expect(buildPageModelText(page)).not.toMatch(/THIRD-PARTY CODE/);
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
    expect(b).toMatch(/have NOT been told what they sell/i);
    expect(b).toMatch(/proves only that the page has a price/i);
  });

  it("tells it to close by naming what went unchecked, and how to fix that", () => {
    const b = brief({ campaign: null });
    expect(b).toMatch(/couldn't check the match/i);
    expect(b).toMatch(/naming the product would let you/i);
  });

  it("skips that line for a homepage, which isn't selling one thing", () => {
    expect(brief({ campaign: null })).toMatch(/plainly sells one thing/i);
  });

  it("switches to the real MATCH check the moment context exists", () => {
    const b = brief({ campaign: { selling: "Glow Serum", price: "$48.00" } });
    expect(b).not.toMatch(/have NOT been told what they sell/i);
    // The "same price" clause is ad-only now: with a catalog row there is no advertised price to
    // match, and asking for one is what sent the read hunting for a price problem. See below.
    expect(b).toMatch(/Check the page against the owner's own record/i);
  });

  it("treats an all-empty campaign object as no context", () => {
    expect(brief({ campaign: { selling: null, price: null } })).toMatch(/have NOT been told what they sell/i);
  });

  // The regression this pins: inspect_landing_page passed { objective } and nothing else, which
  // flipped MATCH on. The model was then asked whether the page matched the ad while holding no
  // description of the ad, so it answered from the page — which only proves the page agrees with
  // itself. An objective is not grounding.
  it("does NOT accept an objective as grounding for the match check", () => {
    expect(brief({ campaign: { objective: "SALES" } })).toMatch(/have NOT been told what they sell/i);
  });

  it("accepts the ad's own promise as grounding, even with no product record", () => {
    const b = brief({ campaign: { objective: "SALES", ad_promise: "Free UK delivery on the Glow Serum" } });
    expect(b).not.toMatch(/have NOT been told what they sell/i);
  });
});

// The analyzer holds the product, the plan AND the ad creatives, but they reach the model through
// its own fact sheet rather than a `campaign` argument. Without an escape hatch the shared brief
// told the best-informed reader in the product that it knew nothing.
describe("contextNote — for callers whose grounding arrives by another route", () => {
  it("turns the match check on and says where to find the context", () => {
    const b = brief({ contextNote: "You already hold the `## PRODUCT` block and the ad creatives." });
    expect(b).not.toMatch(/have NOT been told what they sell/i);
    expect(b).toContain("`## PRODUCT` block");
  });
});

describe("structuredOutput — instructions that only make sense in prose", () => {
  it("drops the end-of-reply line when the caller wants JSON", () => {
    const b = brief({ campaign: null, structuredOutput: true });
    expect(b).toMatch(/have NOT been told what they sell/i); // the check is still honestly off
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
    expect(b).toMatch(/Never cite one back to them/i);
    expect(b).toMatch(/next to the buy box/i);
  });

  it("has nothing to say about sections when it never saw the page", () => {
    expect(brief({ hasVision: false })).not.toMatch(/Never cite a section number/i);
  });
});

/**
 * Two dialects for the same page, and they are not interchangeable. A tool result takes
 * `{type:"media", data:<base64>}`; a user message takes `{type:"image", image:<bytes>}`. Sending the
 * wrong one is rejected by the API with "the messages do not match the ModelMessage[] schema" —
 * which shipped once, because every caller's tests mock the router and never see the shape.
 */
describe("the two ways a page is handed to a model", () => {
  const viewports = {
    mobile: { tiles: [new Uint8Array([1]), new Uint8Array([2])], tiles_truncated: false },
    desktop: { tiles: [new Uint8Array([3])], tiles_truncated: false },
  };

  it("a TOOL RESULT carries base64 media parts", () => {
    const { type, value } = buildPageModelContent("text", viewports);
    expect(type).toBe("content");
    const media = value.filter((p) => p.type === "media");
    expect(media).toHaveLength(3);
    expect(media[0].mediaType).toBe("image/jpeg");
    expect(typeof media[0].data).toBe("string");
    expect(value.some((p) => p.type === "image")).toBe(false);
  });

  it("a USER MESSAGE carries image parts, and no media parts at all", () => {
    const content = buildPageUserContent("text", viewports);
    const images = content.filter((p) => p.type === "image");
    expect(images).toHaveLength(3);
    expect(images[0].image).toBeInstanceOf(Uint8Array);
    expect(content.some((p) => p.type === "media")).toBe(false);
    for (const part of content) expect(["text", "image"]).toContain(part.type);
  });

  it("labels the sections identically in both, or a section number means nothing", () => {
    const labelsOf = (parts) => parts.filter((p) => p.type === "text").map((p) => p.text).slice(1);
    expect(labelsOf(buildPageUserContent("text", viewports)))
      .toEqual(labelsOf(buildPageModelContent("text", viewports).value));
  });

  it("both degrade to text alone when nothing was photographed", () => {
    expect(buildPageUserContent("text", {})).toEqual([{ type: "text", text: "text" }]);
    expect(buildPageModelContent("text", {}).value).toEqual([{ type: "text", text: "text" }]);
  });
});

// The load-time paragraph. Every claim here becomes advice the owner acts on, so a line that fires
// when it shouldn't costs them a change they did not need to make.
describe("the redirect hop is theirs, not one we manufactured", () => {
  const speedText = (speed) =>
    buildPageModelText({
      intro: "Page read",
      situation: PAGE_SITUATIONS.OWNER_ASKED,
      viewports: { mobile: { tiles: [new Uint8Array([1])], tiles_truncated: false } },
      markdown: "Hero copy",
      speed,
    });

  const reading = (url, finalUrl, lcp = 3000) => ({
    paid: { url, final_url: finalUrl, lab: { largest_contentful_paint_ms: lcp } },
    direct: null,
  });

  // ⚠️ THE REGRESSION. pageSpeedCache.canonical() strips "www." so both spellings of a host share
  // one reading — so the URL we measured is the bare host even when the site's real address carries
  // the prefix. Comparing raw hosts reported a redirect WE created and told the owner to point
  // their ad at www.blot.dev, which is very likely where it already points.
  it("says nothing when the only difference is the www. prefix we stripped ourselves", () => {
    const text = speedText(reading("https://blot.dev", "https://www.blot.dev/"));
    expect(text).not.toMatch(/redirects to/i);
    expect(text).not.toMatch(/pays a hop/i);
  });

  it("still reports a genuine cross-host redirect, which really does cost a hop", () => {
    const text = speedText(reading("https://shop.com", "https://shop.myshopify.com/"));
    expect(text).toMatch(/redirects to/i);
    expect(text).toMatch(/point the ad straight at shop\.myshopify\.com/i);
  });

  it("reports a redirect to a different host even when both carry www.", () => {
    const text = speedText(reading("https://www.old.com", "https://www.new.com/"));
    expect(text).toMatch(/redirects to/i);
  });

  it("still reports the load time itself — the fix must not silence the paragraph", () => {
    expect(speedText(reading("https://blot.dev", "https://www.blot.dev/", 6200))).toMatch(/LOAD SPEED: 6\.2s/);
  });
});

/**
 * ⚠️ THE SECOND NUMBER EXISTS TO NAME THE CULPRIT, NOT TO PAD THE REPORT. "Your page is slow" sends
 * the owner nowhere; "it is fine on a desktop, so it is too heavy for a phone" and "it is slow
 * everywhere, so it is your hosting" send them to two different people. Live on blot.dev, without
 * this, the model filled the gap by inventing a cause it had no way to see.
 */
describe("mobile against desktop is a diagnosis", () => {
  const speedText = (speed) =>
    buildPageModelText({
      intro: "Page read",
      situation: PAGE_SITUATIONS.OWNER_ASKED,
      viewports: { mobile: { tiles: [new Uint8Array([1])], tiles_truncated: false } },
      markdown: "Hero copy",
      speed,
    });
  const pair = (mobileLcp, desktopLcp) => ({
    paid: { url: "https://blot.dev", lab: { largest_contentful_paint_ms: mobileLcp } },
    direct: null,
    desktop: desktopLcp == null ? null : { url: "https://blot.dev", lab: { largest_contentful_paint_ms: desktopLcp } },
  });

  it("calls a fast desktop a phone problem, and refuses to guess the cause", () => {
    const text = speedText(pair(4400, 1800));
    expect(text).toMatch(/1\.8s on a DESKTOP/);
    expect(text).toMatch(/phone problem, not a server one/i);
    expect(text).toMatch(/Do not guess at the cause/i);
  });

  it("calls a slow desktop a hosting problem, which is a different fix entirely", () => {
    const text = speedText(pair(4400, 4100));
    expect(text).toMatch(/4\.1s on a DESKTOP/);
    expect(text).toMatch(/NOT a phone problem/);
    expect(text).toMatch(/hosting or the server/i);
  });

  /**
   * ⚠️ THE CASE A RATIO GETS WRONG. Desktop beats mobile on nearly every page, so "1.5x faster"
   * would call this a phone problem — when 3.2s on a DESKTOP is itself slow and the truthful read
   * is that the page is slow for everyone. The question is never how much faster the desktop is,
   * only whether it is actually fine, which is Chrome's 2.5s line and not one of ours.
   */
  it("calls a desktop that is merely faster-but-still-slow a problem for everyone", () => {
    const text = speedText(pair(4400, 3200));
    expect(text).toMatch(/NOT a phone problem/);
    expect(text).not.toMatch(/too heavy for a phone/i);
  });

  /** A page that is already fast does not need to be told which KIND of fast it is. */
  it("stays quiet when the page is not slow to begin with", () => {
    expect(speedText(pair(1900, 900))).not.toMatch(/on a DESKTOP/);
  });

  /** A failed desktop pass costs the diagnosis, never the reading. */
  it("drops the diagnosis rather than the paragraph when desktop never came back", () => {
    const text = speedText(pair(4400, null));
    expect(text).toMatch(/LOAD SPEED: 4\.4s/);
    expect(text).not.toMatch(/on a DESKTOP/);
  });
});

/**
 * ⚠️ THE READ APPLIED ECOMMERCE HABITS TO EVERY BUSINESS BECAUSE IT WAS NEVER TOLD OTHERWISE. Live
 * on blot.dev — a SaaS free trial — it recommended putting $59/month on the first screen, which is
 * sound for a checkout and the opposite for a trial signup, where a price above a "try it free"
 * button reliably lowers signups. It HAD the price and it HAD the objective; a business MODEL is
 * not derivable from either.
 */
describe("whose business the page belongs to", () => {
  const BIZ = { name: "Blot", what_they_do: "AI media buyer", industry: "SaaS", who_they_sell_to: "owners running their own ads" };

  it("ships the profile as facts, and says where it came from", () => {
    const block = buildBusinessContextBlock(BIZ);
    expect(block).toMatch(/WHOSE PAGE THIS IS/);
    expect(block).toMatch(/AI media buyer/);
    expect(block).toMatch(/not from the page/i);
  });

  it("says nothing at all when the profile is empty", () => {
    expect(buildBusinessContextBlock(null)).toBe("");
    expect(buildBusinessContextBlock({})).toBe("");
    expect(buildBusinessContextBlock({ name: null, industry: "" })).toBe("");
  });

  /**
   * ⚠️ THE QUESTION, NOT A PLAYBOOK. A per-business-type rule ("SaaS pages hide price") would only
   * be a different default to misapply. The model reasons better from the business itself.
   */
  it("asks what the page is FOR before judging the first screen", () => {
    const b = brief({ business: BIZ });
    expect(b).toMatch(/what this page is FOR/i);
    expect(b).toMatch(/free trial/i);
    expect(b).not.toMatch(/SaaS pages should/i);
  });

  it("stays quiet about funnel shape when there is no business to reason from", () => {
    expect(brief()).not.toMatch(/what this page is FOR/i);
  });
});

/**
 * ⚠️ ONE THOUGHT, ONE BULLET. The platform started as a second line and sat immediately under
 * "you cannot tell what this runs on" saying the same thing again — the kind of near-duplicate a
 * model averages into a weaker version of both. What you can and cannot know about how a page is
 * built is one guard.
 */
describe("what a fix costs depends on what the page is built on", () => {
  it("points at the platform's own controls when the page named itself", () => {
    const b = brief({ platform: "Shopify" });
    expect(b).toMatch(/built on Shopify/i);
    expect(b).toMatch(/not code/i);
  });

  /** A written report has nobody to answer a question, so it gives the outcome instead of asking. */
  it("gives an outcome rather than asking, since a report cannot ask", () => {
    const b = brief();
    expect(b).toMatch(/outcome to reach/i);
    expect(b).not.toMatch(/\bASK\b/);
  });

  /** The invented-detail guard has to survive the merge — it is the older and the load-bearing half. */
  it("still refuses to invent image formats and hosting", () => {
    expect(brief()).toMatch(/cannot tell you their image formats/i);
    expect(brief({ platform: "Shopify" })).toMatch(/cannot tell you their image formats/i);
  });
});

/**
 * ⚠️ THE ONE PLACE BLOT MAY NAME A CULPRIT, AND ONLY BECAUSE GOOGLE MEASURED IT. Given a load time
 * and a screenshot, the read invented a cause three times on blot.dev — AVIF over WebP, lazy-load
 * the below-fold images, a CDN cache the desktop run disproved — each confident, each a developer's
 * afternoon. Lighthouse names the actual files and the milliseconds in the same response the number
 * came from, and we were throwing that half away.
 */
describe("what Google measured as the cause of a slow page", () => {
  const speedWith = (opportunities) => ({
    paid: { url: "https://blot.dev", lab: { largest_contentful_paint_ms: 7200, opportunities } },
    direct: null,
  });
  const text = (speed) => buildPageModelText({
    intro: "Page read",
    situation: PAGE_SITUATIONS.OWNER_ASKED,
    viewports: { mobile: { tiles: [new Uint8Array([1])], tiles_truncated: false } },
    markdown: "Hero copy",
    speed,
  });

  it("hands over the files and the saving, marked as measurements", () => {
    const t = text(speedWith([
      { id: "unused-javascript", title: "Reduce unused JavaScript", savings_ms: 1200, savings_kb: 340, files: ["main.js"] },
    ]));
    expect(t).toMatch(/WHAT GOOGLE MEASURED AS THE CAUSE/);
    expect(t).toMatch(/Reduce unused JavaScript/);
    expect(t).toMatch(/about 1\.2s/);
    expect(t).toMatch(/340KB/);
    expect(t).toMatch(/main\.js/);
    expect(t).toMatch(/not inferences/i);
  });

  /**
   * ⚠️ THE LOAD-BEARING SENTENCE. A model handed three measured causes will append a fourth that
   * sounds like the others, and by the time it reaches the owner the fourth is indistinguishable.
   */
  it("forbids adding a cause that is not on the list", () => {
    expect(text(speedWith([{ id: "unused-javascript", title: "JS", savings_ms: 900 }])))
      .toMatch(/do NOT add a cause that is not on this list/i);
  });

  /** With nothing measured, the honest answer is the boundary, not a softer guess. */
  it("states the limit plainly when Google named no cause", () => {
    const t = text(speedWith([]));
    expect(t).toMatch(/named no specific cause/i);
    expect(t).toMatch(/Do NOT say what is causing it/i);
    expect(t).toMatch(/re-run this once they have changed something/i);
  });

  it("keeps the limit off the page entirely when there is no speed reading", () => {
    expect(text(null)).not.toMatch(/named no specific cause/i);
  });
});

/**
 * ⚠️ A MEASURED FACT CAN STILL BE OVERSOLD. Live on blot.dev the audits named ONE opportunity worth
 * 0.6s on a page taking 7.2s — eight percent of the problem — and Blot wrote it up as "the main
 * cause". That is a smaller lie than inventing a cause and it lands the same way: the owner trims
 * two scripts, saves half a second, and concludes the analysis was wrong.
 */
describe("how much of the load time the measured causes actually explain", () => {
  const text = (lcpMs, ops) => buildPageModelText({
    intro: "Page read",
    situation: PAGE_SITUATIONS.OWNER_ASKED,
    viewports: { mobile: { tiles: [new Uint8Array([1])], tiles_truncated: false } },
    markdown: "Hero copy",
    speed: { paid: { url: "https://blot.dev", lab: { largest_contentful_paint_ms: lcpMs, opportunities: ops } }, direct: null },
  });

  it("names the share when the list explains only a fraction", () => {
    const t = text(7200, [{ id: "unused-javascript", title: "JS", savings_ms: 600 }]);
    expect(t).toMatch(/about 0\.6s of the 7\.2s/);
    expect(t).toMatch(/never as the whole explanation/i);
  });

  /** Above half, the list genuinely is most of the story and the caveat would just be noise. */
  it("stays quiet when the list is most of the problem", () => {
    expect(text(4000, [{ id: "unused-javascript", title: "JS", savings_ms: 3000 }]))
      .not.toMatch(/of the 4\.0s/);
  });

  it("has nothing to qualify when nothing was measured", () => {
    expect(text(7200, [])).not.toMatch(/account for about/i);
  });
});

/**
 * ⚠️ THE OWNER IS ALMOST NEVER THE PERSON WHO EDITS THE SITE. Handed Lighthouse's file list, the
 * read wrote "get a developer to defer or remove the scripts that are not needed for the first
 * screen" — a ticket, addressed to somebody who is not reading the report. Most people running
 * their own ads are on Shopify, Wix, a funnel builder, or a site somebody else built, and an
 * instruction they cannot personally carry out reads as "this is not for you".
 *
 * The measurement still earns its place. What changes is who the sentence is addressed to.
 */
describe("the report speaks to the owner, not to their developer", () => {
  const text = (ops) => buildPageModelText({
    intro: "Page read",
    situation: PAGE_SITUATIONS.OWNER_ASKED,
    viewports: { mobile: { tiles: [new Uint8Array([1])], tiles_truncated: false } },
    markdown: "Hero copy",
    speed: { paid: { url: "https://blot.dev", lab: { largest_contentful_paint_ms: 7200, opportunities: ops } }, direct: null },
  });

  it("forbids handing the fix out as a job", () => {
    const t = text([{ id: "unused-javascript", title: "JS", savings_ms: 600 }]);
    expect(t).toMatch(/no telling them to get, ask or hire a developer/i);
    expect(t).toMatch(/report, not a ticket/i);
  });

  it("asks for plain words the owner can repeat, and keeps the measurement", () => {
    const t = text([{ id: "unused-javascript", title: "JS", savings_ms: 600 }]);
    expect(t).toMatch(/plain words the owner can repeat/i);
    expect(t).toMatch(/scripts it never uses/i);
  });

  /** Nothing to soften when Google measured no cause — that branch says its own thing. */
  it("says nothing about tickets when there is no cause to report", () => {
    expect(text([])).not.toMatch(/report, not a ticket/i);
  });
});

/**
 * ⚠️ THE PRICE WE SEND IS THE ENTRY PRICE, AND CALLING IT "price" MADE IT THE WHOLE TRUTH.
 * nomohaus.com's record says $37 and its page offers "Buy 1 — $37.00": they AGREE. What Blot kept
 * reporting was that the buy box pre-selects a $99 three-pack — which the record says nothing about
 * — and its fix was to land every visitor on the cheapest option, lowering what the store earns.
 *
 * ⚠️ AND A PROHIBITION DID NOT FIX IT. An earlier pass added "never assume the record is right,
 * never tell them to charge less to match it" and the finding came back unchanged, because it was
 * losing to the frame around it. What works is scoping the check: what the number IS, and what a
 * mismatch MEANS.
 */
/**
 * ⚠️ SIX ATTEMPTS AT ONE FINDING, AND THE FIELD NAME WAS THE BUG THE WHOLE TIME.
 *
 * On nomohaus.com the record holds $37 and the page's buy box pre-selects a $99 three-pack. Every
 * run opened with "default the buy box to Buy 1 at $37" — which drags average order value from $99
 * back toward $37 — and each attempt to stop it added another sentence: a prohibition, a definition
 * of `price`, `typical_order` as a counterweight, then a computed paragraph arguing the bundle was
 * working. By the last run the read CREDITED the bundle for producing the $99 in `working` AND still
 * filed the recommendation. A model agreeing with the prose and losing to the frame.
 *
 * The frame was the field name. `product.price_cents` is `variants[0].price` — ONE row out of the
 * catalog — and calling it `price` told the model it was THE price of this product, which a page
 * showing $99 first plainly contradicts. It reported a real mismatch off a made-up premise, and
 * nothing written nearby outranks a field's own name.
 *
 * These tests assert the LABEL and the absence of the four sentences that used to defend it.
 */
describe("what the record's price actually claims", () => {
  const record = { selling: "Ellie Pad", price: "$37.00", typical_order: "$99.00" };
  const block = () => buildCampaignContextBlock(record);

  it("calls it a catalog price, which cannot claim to be the page's headline", () => {
    expect(block()).toContain('"catalog_price": "$37.00"');
    expect(block()).not.toMatch(/"price":/);
  });

  /** The value is untouched; only the key it arrives under changes. */
  it("renames without altering what was sent", () => {
    expect(block()).toContain("$37.00");
    expect(block()).toContain('"typical_order": "$99.00"');
  });

  it("says the record is not the page's whole price structure", () => {
    expect(block()).toMatch(/not the page's whole price structure/i);
    expect(block()).toMatch(/bundles, tiers or options the record does not list/i);
  });

  /**
   * ⚠️ THE POINT OF THE RENAME IS THAT THE EXPLANATIONS COULD GO. If these come back, the label has
   * stopped carrying its own meaning and something is being defended in prose again.
   */
  it("no longer explains the field, because the field explains itself", () => {
    const b = block();
    expect(b).not.toMatch(/ENTRY price/i);
    expect(b).not.toMatch(/cheapest single unit/i);
    expect(b).not.toMatch(/ALREADY WORKING/);
    expect(b).not.toMatch(/is not a finding\b.*typical/i);
  });

  /** A mismatch stays defined, because the real one still has to be catchable. */
  it("keeps a mismatch meaning the page does not offer this at all", () => {
    expect(block()).toMatch(/not offering this at all, or selling something else/i);
  });

  /**
   * ⚠️ "THE SAME PRICE" IS THE PRIMING. With no ad there is no advertised price to match, and asking
   * for one is what sent it looking for a price problem in the first place.
   */
  it("does not ask for a matching price when there is no ad", () => {
    const b = block();
    expect(b).not.toMatch(/the same price/i);
    expect(b).toMatch(/No ad was read/i);
    expect(b).toMatch(/never say what their ad promises/i);
  });

  /** With real ad copy the check IS a comparison, and that half must survive the rewrite. */
  it("still asks the analyzer to check the page against live ad copy", () => {
    const withAd = buildCampaignContextBlock({ selling: "Serum", price: "$48.00", ad_promise: "20% off" });
    expect(withAd).toMatch(/Check the page against it/i);
    expect(withAd).toMatch(/THAT specific sentence/i);
    // ...and the catalog price is labelled honestly there too.
    expect(withAd).toContain('"catalog_price": "$48.00"');
  });
});

describe("trimming something too long to render", () => {
  it("ends on a whole word rather than mid-word", () => {
    const out = clampSentence("Make the buy box and the button visible before scrolling on desktop", 60);
    expect(out.endsWith("…")).toBe(true);
    // Whatever it kept, the last thing before the ellipsis is a complete word.
    expect(out.replace(/…$/, "").split(" ").pop()).toMatch(/^\w+$/);
  });

  /** A sentence end is still the better cut when there is one in range. */
  it("prefers a sentence end when one is close enough", () => {
    expect(clampSentence("Put the price above the button. Then move the reviews up the page.", 40))
      .toBe("Put the price above the button.");
  });

  it("leaves anything already short enough exactly as written", () => {
    expect(clampSentence("Show the price on the first screen", 60)).toBe("Show the price on the first screen");
  });

  /** No usable break at all — a single very long token — still has to come back bounded. */
  it("still trims when there is no word boundary to find", () => {
    const out = clampSentence("x".repeat(100), 20);
    expect(out.length).toBeLessThanOrEqual(21);
  });
});

/**
 * ⚠️ LIGHTHOUSE'S OPPORTUNITIES ARE LAB NUMBERS AND THE VERDICT OFTEN IS NOT. On nomohaus.com the
 * stored reading held field_lcp 1196 — real Chrome visitors, 1.2s — beside a lab_lcp of 33129.
 * Lighthouse simulated a 33-SECOND render of a page real people load in just over one, and its
 * savings are measured against that 33 seconds. Handed those for a fast page, the read is being
 * invited to write a finding about a problem nobody has.
 */
describe("causes are only offered for a page that is actually slow", () => {
  const text = (fieldLcp, labLcp, ops) => buildPageModelText({
    intro: "Page read",
    situation: PAGE_SITUATIONS.OWNER_ASKED,
    viewports: { mobile: { tiles: [new Uint8Array([1])], tiles_truncated: false } },
    markdown: "Hero copy",
    speed: {
      paid: {
        url: "https://shop.com",
        field: fieldLcp == null ? null : { largest_contentful_paint_ms: fieldLcp },
        lab: { largest_contentful_paint_ms: labLcp, opportunities: ops },
      },
      direct: null,
    },
  });
  const OPS = [{ id: "unused-javascript", title: "Reduce unused JavaScript", savings_ms: 2000 }];

  /** The exact nomohaus.com shape: fast for real visitors, catastrophic in the simulator. */
  it("offers nothing when real visitors get the page fast", () => {
    const t = text(1196, 33129, OPS);
    expect(t).not.toMatch(/WHAT GOOGLE MEASURED AS THE CAUSE/);
    expect(t).not.toMatch(/Reduce unused JavaScript/);
  });

  it("still offers them when the page really is slow", () => {
    expect(text(null, 7200, OPS)).toMatch(/WHAT GOOGLE MEASURED AS THE CAUSE/);
  });

  /** A fast page needs no boundary statement either — there is nothing to be careful about. */
  it("says nothing about limits on a page with no speed problem", () => {
    expect(text(1196, 33129, [])).not.toMatch(/named no specific cause/i);
  });
});
