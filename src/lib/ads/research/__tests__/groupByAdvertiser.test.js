import { describe, it, expect } from "vitest";
import {
  dedupeAdvertisers, groupByAdvertiser, longestRunning, mediaMixPills, relevantFirst, runningDays,
  looksForeign,
  onTopicCount,
  isPageLikeAd,
  looksLikeFunnel,
  termReach,
  isAdvertorial,
} from "../groupByAdvertiser";

const ad = (page_name, page_id, start, extra = {}) => ({
  page_name,
  page_id,
  ad_delivery_start_time: start,
  ...extra,
});

describe("who counts as a competitor", () => {
  it("groups a keyword search by the page that ran each ad", () => {
    const out = groupByAdvertiser([
      ad("Furbo", "1", "2026-01-01"),
      ad("Furbo", "1", "2026-02-01"),
      ad("CoolPaw", "2", "2026-01-01"),
      ad("CoolPaw", "2", "2026-03-01"),
    ], { minAds: 2 });

    expect(out.map((b) => b.page_name)).toEqual(["Furbo", "CoolPaw"]);
    expect(out[0].ad_count).toBe(2);
  });

  /**
   * ⚠️ THE MOST OBVIOUS WAY THIS FEATURE CAN LOOK STUPID. A brand's own ads
   * shown back to them as their competition, on the screen where they are
   * deciding whether Blot can think.
   */
  it("never lists the visitor's own brand", () => {
    const out = groupByAdvertiser([
      ad("NomoHaus", "9", "2026-01-01"),
      ad("NomoHaus", "9", "2026-02-01"),
      ad("Furbo", "1", "2026-01-01"),
      ad("Furbo", "1", "2026-02-01"),
    ], { brandName: "NomoHaus", minAds: 2 });

    expect(out.map((b) => b.page_name)).toEqual(["Furbo"]);
  });

  it("catches the own-brand page under a different page name, via the domain", () => {
    // "NomoHaus Pets" is not "NomoHaus" as a string, but the ad links to their site.
    const out = groupByAdvertiser([
      ad("Pet Things Daily", "9", "2026-01-01", { ad_creative_link_captions: ["nomohaus.com"] }),
      ad("Pet Things Daily", "9", "2026-02-01", { ad_creative_link_captions: ["nomohaus.com"] }),
      ad("Furbo", "1", "2026-01-01"),
      ad("Furbo", "1", "2026-02-01"),
    ], { brandName: "Totally Different", host: "www.nomohaus.com", minAds: 2 });

    expect(out.map((b) => b.page_name)).toEqual(["Furbo"]);
  });

  it("ignores casing, punctuation and a legal suffix when matching the brand", () => {
    const out = groupByAdvertiser([
      ad("NOMO-HAUS LLC", "9", "2026-01-01"),
      ad("NOMO-HAUS LLC", "9", "2026-02-01"),
    ], { brandName: "NomoHaus", minAds: 2 });

    expect(out).toEqual([]);
  });

  it("drops an advertiser with too little to show", () => {
    // One ad is not a section. It is a brand that happened to match a keyword.
    const out = groupByAdvertiser([
      ad("OneOff", "3", "2026-01-01"),
      ad("Furbo", "1", "2026-01-01"),
      ad("Furbo", "1", "2026-02-01"),
    ], { minAds: 2 });

    expect(out.map((b) => b.page_name)).toEqual(["Furbo"]);
  });

  it("still groups a page that has no id, by its name", () => {
    const out = groupByAdvertiser([
      ad("Furbo", null, "2026-01-01"),
      ad("Furbo", null, "2026-02-01"),
    ], { minAds: 2 });

    expect(out[0].ad_count).toBe(2);
  });

  it("survives junk without throwing", () => {
    expect(groupByAdvertiser(null)).toEqual([]);
    expect(groupByAdvertiser([null, undefined, {}])).toEqual([]);
  });
});

describe("the longest-running ads", () => {
  it("puts the oldest start date first, because that is the longest run", () => {
    const out = longestRunning([
      ad("A", "1", "2026-06-01"),
      ad("A", "1", "2025-01-01"),
      ad("A", "1", "2026-01-01"),
    ]);
    expect(out.map((a) => a.ad_delivery_start_time)).toEqual([
      "2025-01-01", "2026-01-01", "2026-06-01",
    ]);
  });

  it("parks undated ads at the end rather than letting them win either extreme", () => {
    const out = longestRunning([
      ad("A", "1", null),
      ad("A", "1", "2026-01-01"),
    ]);
    expect(out[0].ad_delivery_start_time).toBe("2026-01-01");
  });

  it("caps at the limit", () => {
    const many = Array.from({ length: 12 }, (_, i) => ad("A", "1", `2026-01-${String(i + 1).padStart(2, "0")}`));
    expect(longestRunning(many, 5)).toHaveLength(5);
  });
});

describe("how long it has run", () => {
  it("counts days from the start date", () => {
    const now = Date.parse("2026-03-01");
    expect(runningDays({ ad_delivery_start_time: "2026-01-01" }, now)).toBe(59);
  });

  it("is null with no date, rather than zero", () => {
    // Zero would render as "running 0 days", which is a claim. Null renders nothing.
    expect(runningDays({})).toBeNull();
  });
});

describe("the same creative twice", () => {
  /**
   * ⚠️ THE BUG A REAL RUN SURFACED. NomoHaus's competitor section showed "2 ads
   * running" and both were the same cat tree — rankCompetitorAds keys on the ad
   * COPY, and the two bodies differed by a few words. A section that shows one
   * creative twice makes the brand look busier than it is.
   */
  it("folds two ads that share a creative into one", () => {
    const out = groupByAdvertiser([
      { page_id: "1", page_name: "Furbo", creative_image_url: "https://cdn/x.jpg?sig=aaa", ad_creative_bodies: ["Buy now"] },
      { page_id: "1", page_name: "Furbo", creative_image_url: "https://cdn/x.jpg?sig=bbb", ad_creative_bodies: ["Buy today"] },
    ]);
    expect(out[0].ad_count).toBe(1);
  });

  it("keeps two genuinely different creatives", () => {
    const out = groupByAdvertiser([
      { page_id: "1", page_name: "Furbo", creative_image_url: "https://cdn/x.jpg" },
      { page_id: "1", page_name: "Furbo", creative_image_url: "https://cdn/y.jpg" },
    ]);
    expect(out[0].ad_count).toBe(2);
  });

  /**
   * ⚠️ WHY A REAL SEARCH RETURNED ONE COMPETITOR. The floor was two ads, and in
   * a niche keyword most advertisers surface once — so nearly every candidate
   * was thrown away before the model could judge any of them.
   */
  it("keeps an advertiser that only surfaced once", () => {
    const out = groupByAdvertiser([
      { page_id: "1", page_name: "Furbo", creative_image_url: "https://cdn/a.jpg" },
      { page_id: "2", page_name: "CoolPaw", creative_image_url: "https://cdn/b.jpg" },
      { page_id: "3", page_name: "PetCo", creative_image_url: "https://cdn/c.jpg" },
    ]);
    expect(out.map((b) => b.page_name)).toEqual(["Furbo", "CoolPaw", "PetCo"]);
  });
});

describe("how a brand buys", () => {
  it("counts each format", () => {
    const pills = mediaMixPills([
      { media_type: "video" }, { media_type: "video" }, { media_type: "video" },
      { media_type: "image" }, { media_type: "image" },
      { media_type: "carousel" },
    ]);
    expect(pills).toEqual([
      { key: "video", count: 3, label: "videos" },
      { key: "image", count: 2, label: "images" },
      { key: "carousel", count: 1, label: "carousel" },
    ]);
  });

  it("drops formats the brand is not running, rather than printing a zero", () => {
    expect(mediaMixPills([{ media_type: "video" }])).toEqual([
      { key: "video", count: 1, label: "video" },
    ]);
  });

  it("reads an older stored ad that predates media_type", () => {
    // A lead stored before the field existed still has the creative urls.
    const pills = mediaMixPills([{ creative_video_url: "https://cdn/v.mp4" }, {}]);
    expect(pills).toEqual([
      { key: "video", count: 1, label: "video" },
      { key: "image", count: 1, label: "image" },
    ]);
  });
});

/**
 * ⚠️ ALL THREE OF THESE CAME FROM ONE REAL RUN THAT LOOKED BUSIER AND WAS WORSE.
 * Fifteen ads across three brands, and the reader learned less than from the
 * four ads it replaced.
 */
describe("what a real run got wrong", () => {
  it("treats one company's two Facebook pages as one advertiser", () => {
    // "Rhykin Pet Co" and "Pet Health Insiders" both point at RHYKIN.COM. The
    // second is Rhykin's advertorial page, and it took a slot from a real rival.
    const out = dedupeAdvertisers([
      { page_name: "Pet Health Insiders", ad_count: 30, ads: [{ link_domain: "RHYKIN.COM" }] },
      { page_name: "Rhykin Pet Co", ad_count: 28, ads: [{ link_domain: "RHYKIN.COM" }] },
      { page_name: "The Dog Hub Co.", ad_count: 18, ads: [{ link_domain: "THEDOGHUBCO.COM" }] },
    ]);
    expect(out.map((b) => b.page_name)).toEqual(["Pet Health Insiders", "The Dog Hub Co."]);
  });

  it("keeps the page with more to show when two share a domain", () => {
    const out = dedupeAdvertisers([
      { page_name: "Content Page", ad_count: 2, ads: [{ link_domain: "BRAND.COM" }] },
      { page_name: "Brand", ad_count: 20, ads: [{ link_domain: "BRAND.COM" }] },
    ]);
    expect(out.map((b) => b.page_name)).toEqual(["Brand"]);
  });

  it("keeps two brands that merely have no domain on file", () => {
    const out = dedupeAdvertisers([
      { page_name: "A", ad_count: 3, ads: [{}] },
      { page_name: "B", ad_count: 2, ads: [{}] },
    ]);
    expect(out).toHaveLength(2);
  });

  /**
   * ⚠️ THE REGRESSION THE LIBRARY FETCH INTRODUCED. We found Rhykin by searching
   * "pet cooling mat", read their whole page, and showed their five longest
   * runners — all deshedding combs. True, durable, and about a product the
   * visitor does not sell.
   */
  it("shows ads about what we searched for, not a brand's oldest campaign", () => {
    const combs = [
      { ad_creative_bodies: ["The #1 Groomer-Approved Solution for Shedding"], ad_delivery_start_time: "2025-01-01" },
    ];
    const mats = [
      { ad_creative_bodies: ["Our cooling mat gives instant relief"], ad_delivery_start_time: "2026-01-01" },
    ];
    const out = relevantFirst([...combs, ...mats], ["pet cooling mat"], 1);
    expect(out[0].ad_creative_bodies[0]).toMatch(/cooling mat/);
  });

  it("fills the remaining slots rather than leaving a brand looking empty", () => {
    const out = relevantFirst([
      { ad_creative_bodies: ["cooling mat for dogs"], ad_delivery_start_time: "2026-01-01" },
      { ad_creative_bodies: ["deshedding comb"], ad_delivery_start_time: "2025-01-01" },
    ], ["pet cooling mat"], 5);
    expect(out).toHaveLength(2);
    expect(out[0].ad_creative_bodies[0]).toMatch(/cooling mat/);
  });

  it("falls back to longevity when there is nothing to match on", () => {
    const ads = [
      { ad_creative_bodies: ["b"], ad_delivery_start_time: "2026-01-01" },
      { ad_creative_bodies: ["a"], ad_delivery_start_time: "2025-01-01" },
    ];
    expect(relevantFirst(ads, [], 1)[0].ad_creative_bodies[0]).toBe("a");
  });

  /**
   * ⚠️ FIVE ASSETS, ONE CAMPAIGN. Rhykin ran "The #1 Groomer-Approved Solution
   * for Shedding" as five separate videos at 110 days. Distinct files, so the
   * creative-url key kept all five, and the reader saw one ad five times.
   */
  it("folds one message cut into several assets", () => {
    const out = groupByAdvertiser([
      { page_id: "1", page_name: "Rhykin", creative_video_url: "https://cdn/a.mp4", ad_creative_bodies: ["The #1 Groomer-Approved Solution for Shedding today"] },
      { page_id: "1", page_name: "Rhykin", creative_video_url: "https://cdn/b.mp4", ad_creative_bodies: ["The #1 Groomer-Approved Solution for Shedding today"] },
      { page_id: "1", page_name: "Rhykin", creative_video_url: "https://cdn/c.mp4", ad_creative_bodies: ["A completely different message about cooling mats entirely"] },
    ]);
    expect(out[0].ad_count).toBe(2);
  });

  it("does not fold two short captions that happen to be terse", () => {
    // Under 20 characters there is not enough copy to call it a match, and
    // collapsing on it would hide genuinely different ads.
    const out = groupByAdvertiser([
      { page_id: "1", page_name: "X", creative_image_url: "https://cdn/1.jpg", ad_creative_bodies: ["Shop now"] },
      { page_id: "1", page_name: "X", creative_image_url: "https://cdn/2.jpg", ad_creative_bodies: ["Shop now"] },
    ]);
    expect(out[0].ad_count).toBe(2);
  });
});

describe("advertisers selling into another market", () => {
  it("drops a country-code destination", () => {
    // Live probing of a US skincare brand returned Olay pointing at shopee.ph.
    const out = dedupeAdvertisers([
      { page_name: "Olay", ad_count: 13, ads: [{ link_domain: "shopee.ph" }] },
      { page_name: "Maelove", ad_count: 23, ads: [{ link_domain: "maelove.com" }] },
    ]);
    expect(out.map((b) => b.page_name)).toEqual(["Maelove"]);
  });

  it("drops a localised subdomain", () => {
    // de.typology.com is Typology Germany, not who a US brand bids against.
    expect(looksForeign("de.typology.com")).toBe(true);
  });

  /**
   * ⚠️ .co READS AS A COUNTRY CODE AND IS USED AS A GENERIC ONE. pelsbarn.co is
   * a real US competitor that showed up in every NomoHaus run; rejecting it to
   * catch a rarer mistake would be the wrong trade.
   */
  it("keeps the generic endings that look like country codes", () => {
    for (const d of ["pelsbarn.co", "maelove.io", "brand.ai", "shop.me"]) {
      expect(looksForeign(d), d).toBe(false);
    }
  });

  it("keeps a plain US domain", () => {
    expect(looksForeign("skinceuticals.com")).toBe(false);
    expect(looksForeign(null)).toBe(false);
  });
});

/**
 * ⚠️ IT COUNTS, IT DOES NOT JUDGE. This was `advertisesTheThing`, a boolean gate
 * with a one-fifth threshold applied AFTER the pick — and it deleted Madgicx,
 * the one genuine rival in a live set of three, 27 ads, because their copy reads
 * "Your workflow right now is just a stack of tabs held together by stress" and
 * matches no searched phrase. The keyword-stuffed personal brands it kept say
 * "AI powered ad optimization" outright. A filter that selects for keyword
 * stuffing and against good creative is doing the opposite of its job.
 *
 * The count is still real evidence and still goes to the read gate. What is gone
 * is the threshold, and with it the veto over a model that can read the copy.
 */
describe("the on-topic count", () => {
  /**
   * ⚠️ A BRAND ENTERS THE POOL ON ONE MATCHING AD. Reading its page can then
   * reveal that ad was the outlier — Rhykin qualified on a cooling mat and
   * turned out to be running a deshedding comb campaign.
   */
  it("counts the ads that mention what we searched for", () => {
    const ads = [
      { ad_creative_bodies: ["Our cooling mat gives instant relief"] },
      { ad_creative_bodies: ["Something else entirely"] },
    ];
    expect(onTopicCount(ads, ["pet cooling mat"])).toEqual({ hits: 1, total: 2 });
  });

  it("reports zero for a library about something else, rather than a verdict", () => {
    const ads = [
      { ad_creative_bodies: ["The #1 groomer-approved deshedding brush"] },
      { ad_creative_bodies: ["Save on nail clippers this week"] },
    ];
    expect(onTopicCount(ads, ["pet cooling mat"])).toEqual({ hits: 0, total: 2 });
  });

  /**
   * ⚠️ THE MEASURED FAILURE THAT ENDED THE VETO. Real marketing copy matches no
   * search phrase, and under a threshold that read as "off topic".
   */
  it("reports zero for a real rival who simply writes like a marketer", () => {
    const madgicx = [
      { ad_creative_bodies: ["She hasn't touched Ads Manager in months and her ROAS has never been higher"] },
      { ad_creative_bodies: ["Your workflow right now is just a stack of tabs held together by stress"] },
    ];
    expect(onTopicCount(madgicx, ["Automate Meta ads", "AI ad management platform"]))
      .toEqual({ hits: 0, total: 2 });
  });

  it("has no opinion when there is nothing to match against", () => {
    // No terms means every ad counts, so the read gate is told nothing useful
    // rather than told something false.
    expect(onTopicCount([{ ad_creative_bodies: ["anything"] }], []))
      .toEqual({ hits: 1, total: 1 });
  });

  it("survives an empty library", () => {
    expect(onTopicCount([], ["flower shop"])).toEqual({ hits: 0, total: 0 });
  });
});

describe("cross-term corroboration", () => {
  /**
   * ⚠️ THE CHEAPEST EVIDENCE THAT A BRAND IS REAL. An affiliate network farms
   * one phrase; a genuine competitor sells the product, so several ways of
   * describing it find them. Free, because two searches already run.
   */
  it("counts how many different searches found a brand", () => {
    expect(termReach({ ads: [{ _term: "a" }, { _term: "a" }, { _term: "b" }] })).toBe(2);
    expect(termReach({ ads: [{ _term: "a" }, { _term: "a" }] })).toBe(1);
  });

  it("is zero rather than throwing when nothing was tagged", () => {
    expect(termReach({ ads: [{}] })).toBe(0);
    expect(termReach({})).toBe(0);
  });
});

/**
 * The advertorial filter. Lengths here are the real ones measured across the
 * three live Lolliday runs — see MAX_AD_BODY for where they came from.
 */
describe("isAdvertorial", () => {
  const withBody = (n) => ({ ad_creative_bodies: ["x".repeat(n)] });

  it("keeps the longest genuine vendor ad seen live (1179 chars)", () => {
    expect(isAdvertorial(withBody(1179))).toBe(false);
  });

  it("drops the shortest advertorial seen live (1743 chars)", () => {
    expect(isAdvertorial(withBody(1743))).toBe(true);
  });

  it("drops a 22k-character supplement advertorial", () => {
    expect(isAdvertorial(withBody(22012))).toBe(true);
  });

  it("treats a missing body as not an advertorial", () => {
    expect(isAdvertorial({})).toBe(false);
    expect(isAdvertorial(null)).toBe(false);
  });
});

describe("groupByAdvertiser drops advertorial farms", () => {
  const body = (n) => "x".repeat(n);

  it("removes an advertiser whose ads are all long-form advertorials", () => {
    const ads = [
      { page_name: "Bounce House Atlanta", page_id: "1", ad_creative_bodies: [body(474)], creative_image_url: "a.jpg" },
      { page_name: "Bounce House Atlanta", page_id: "1", ad_creative_bodies: [body(518)], creative_image_url: "b.jpg" },
      { page_name: "The Vascular Standard", page_id: "2", ad_creative_bodies: [body(18261)], creative_image_url: "c.jpg" },
      { page_name: "The Vascular Standard", page_id: "2", ad_creative_bodies: [body(29590)], creative_image_url: "d.jpg" },
    ];
    const out = groupByAdvertiser(ads, {});
    expect(out.map((b) => b.page_name)).toEqual(["Bounce House Atlanta"]);
  });

  it("keeps a real brand that happens to run one long ad, on its shorter ones", () => {
    const ads = [
      { page_name: "Jumptastic", page_id: "1", ad_creative_bodies: [body(664)], creative_image_url: "a.jpg" },
      { page_name: "Jumptastic", page_id: "1", ad_creative_bodies: [body(9000)], creative_image_url: "b.jpg" },
    ];
    const [brand] = groupByAdvertiser(ads, {});
    expect(brand.page_name).toBe("Jumptastic");
    expect(brand.ad_count).toBe(1);
  });
});

/**
 * Every fixture below is copy taken from a real run that beat the old gates.
 */
describe("page-like ads", () => {
  const body = (text, extra = {}) => ({ ad_creative_bodies: [text], ...extra });

  it("recognises a Like Page promo, which sells nothing", () => {
    expect(isPageLikeAd({ cta_text: "Like Page" })).toBe(true);
    expect(isPageLikeAd({ cta_text: "like page" })).toBe(true);
    expect(isPageLikeAd({ cta_text: "Follow Page" })).toBe(true);
  });

  it("leaves a commercial CTA alone", () => {
    expect(isPageLikeAd({ cta_text: "Shop now" })).toBe(false);
    expect(isPageLikeAd({ cta_text: "Book now" })).toBe(false);
    expect(isPageLikeAd({})).toBe(false);
  });

  /**
   * ⚠️ THE CTA, NOT THE DOMAIN. A local service business with no website points
   * its real ads at Facebook, which is why NOT_A_BRAND_DOMAIN exists. Judging on
   * the domain would delete those ads along with the page promos.
   */
  it("keeps a real ad that happens to link to Facebook", () => {
    expect(isPageLikeAd({ link_domain: "facebook.com", cta_text: "Send message" })).toBe(false);
  });

  /**
   * The measured failure: Rockcastle Florist's oldest ad was a Like Page promo
   * running 1,863 days, so longevity ordering handed it the first card and it
   * produced the run's entire longest_days.
   */
  it("keeps a five-year page promo out of the proven slot", () => {
    const ads = [
      body("Rockcastle Florist is a local florist with three locations", {
        ad_delivery_start_time: "2021-07-27", cta_text: "Like Page",
      }),
      body("Rockcastle Florist offers the best selection of fresh flowers & gifts", {
        ad_delivery_start_time: "2025-01-24", cta_text: "Shop now",
      }),
    ];
    const shown = relevantFirst(ads, [], 5);
    expect(shown).toHaveLength(1);
    expect(shown[0].cta_text).toBe("Shop now");
  });
});

describe("the on-topic gate matches phrases, not loose words", () => {
  const body = (text) => ({ ad_creative_bodies: [text] });

  /**
   * ⚠️ THE ALIBABA REGRESSION. Searching "flower shop" and "flower delivery" put
   * "shop" and "delivery" into one bag of tokens, and every Alibaba ad says
   * "Shop smarter" or "Fast 7-day delivery". Two unrelated words carried a
   * Chinese wholesale marketplace onto an Atlanta florist's report.
   */
  it("rejects a marketplace that only matches stray words", () => {
    const ads = [
      body("Shop smarter with the Alibaba B2B App! Explore millions of products"),
      body("Trending products at wholesale prices! Fast 7-day delivery, you sell"),
      body("Source Apparel on Alibaba.com. World's Leading B2B Marketplace."),
    ];
    expect(onTopicCount(ads, ["flower shop", "flower delivery"]).hits).toBe(0);
  });

  it("counts a florist whose ads carry the whole phrase", () => {
    const ads = [
      body("Shop our best selling flower arrangements from our flower shop"),
      body("Same day flower delivery across the city"),
    ];
    expect(onTopicCount(ads, ["flower shop", "flower delivery"]).hits).toBe(2);
  });

  // One match in thirty is the outlier. The count says so; the read gate rules.
  it("reports the share when the match is a single stray ad in a big library", () => {
    const ads = [body("Our cooling mat gives instant relief")]
      .concat(Array.from({ length: 29 }, () => body("Deshedding brush for heavy coats")));
    expect(onTopicCount(ads, ["cooling mat"])).toEqual({ hits: 1, total: 30 });
  });
});

/**
 * ⚠️ "shortlist 1 of 10" — nine real Atlanta florists deleted for not owning a
 * website. Requiring a brand domain was meant to catch a quiz funnel; a local
 * business boosts posts or links to its Facebook page, and NOT_A_BRAND_DOMAIN
 * says so in its own comment. The test is the destination's CHARACTER now.
 */
describe("funnels versus businesses without a website", () => {
  const linked = (...domains) => domains.map((link_domain) => ({ link_domain }));

  it("keeps a local business that boosts posts with no link at all", () => {
    expect(looksLikeFunnel([{ ad_creative_bodies: ["Fresh flowers daily"] }])).toBe(false);
  });

  it("keeps a shop whose only destination is its Facebook page", () => {
    expect(looksLikeFunnel(linked("facebook.com", "facebook.com"))).toBe(false);
  });

  it("keeps a shop that links to Instagram", () => {
    expect(looksLikeFunnel(linked("instagram.com"))).toBe(false);
  });

  it("catches the quiz host that motivated the old domain rule", () => {
    expect(looksLikeFunnel(linked("quiz.try-turmskin.com"))).toBe(true);
  });

  it("catches link shorteners and landing subdomains", () => {
    expect(looksLikeFunnel(linked("geni.us"))).toBe(true);
    expect(looksLikeFunnel(linked("go.example.com"))).toBe(true);
    expect(looksLikeFunnel(linked("lp.example.com"))).toBe(true);
  });

  it("keeps a real brand", () => {
    expect(looksLikeFunnel(linked("hallsflowershop.com"))).toBe(false);
    expect(looksLikeFunnel(linked("www.jumptastic.com"))).toBe(false);
  });

  // One funnel link among real ones is not a funnel advertiser.
  it("needs every destination to be a funnel, not just one", () => {
    expect(looksLikeFunnel(linked("hallsflowershop.com", "bit.ly"))).toBe(false);
  });
});
