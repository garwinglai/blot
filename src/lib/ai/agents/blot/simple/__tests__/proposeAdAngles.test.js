/**
 * The ads step — the one thing still put to the owner for approval.
 *
 * Two properties carry the weight. The set has to be a real test (no two ANGLES arguing
 * the same motivation, no ad claiming an image nobody shared), and a picture direction
 * has to be the OWNER's. The second is the scar: a shot described in chat and then
 * generated from something else collects agreement for an ad that never existed, and this
 * field is honored literally at render time, so an invented line becomes a real ad nobody
 * asked for.
 *
 * ⚠️ AN ANGLE CAN CARRY SEVERAL ADS, so the uniqueness rule is per ANGLE, not per ad.
 * The distinctness that has to hold is between angles — `deriveAngleKey` stamps
 * angle_strategy as the ad's angle key, so two angles sharing one are recorded as a
 * single angle and no later read can say which of them worked. Inside an angle the
 * opposite has to hold: its ads must agree on what they argue, or the grouping is a
 * label with nothing behind it.
 */
import { describe, it, expect } from "vitest";
import { checkAngles, overCapacity, anglesResult, echoesBrandKit } from "../proposeAdAngles";
import { capacityLine } from "@/lib/ads/campaignFlow/angles/adCapacity";

const ad = (over = {}) => ({
  angle: "Hands off", angle_strategy: "time_saving", buyer_reason: "no time", awareness: "solution_aware",
  hook: "Your ads shouldn't need you", primary_text: "Blot runs them for you every day.", headline: "Ads that run themselves", description: "Free for 7 days",
  creative_source: "generate", asset_id: null, from_owner: false, picture_direction: "", ...over,
});
const research = { sections: { creatives: { shared: [{ asset_id: "a1", kind: "finished_ad" }] } } };
const said = (text) => [{ role: "user", content: text }];
const check = (ads, transcript = []) => checkAngles({ ads, research, transcript });

describe("a set that holds up", () => {
  it("passes a clean pair", () => {
    expect(check([ad(), ad({ angle: "Cost", angle_strategy: "cost_value", primary_text: "It costs less than an agency." })])).toEqual([]);
  });
});

describe("an angle can carry more than one ad", () => {
  const second = { hook: "Stop babysitting your ad account", primary_text: "Blot checks it while you work.", headline: "It watches so you don't" };

  it("takes two ads arguing the same angle", () => {
    expect(check([ad(), ad(second), ad({ angle: "Cost", angle_strategy: "cost_value", buyer_reason: "agencies cost more", primary_text: "It costs less than an agency." })])).toEqual([]);
  });

  // The label is the grouping. Ads under it that attack different motivations are two
  // angles wearing one name, and only one of them can own the angle key.
  it("catches an angle whose ads disagree about the motivation", () => {
    expect(check([ad(), ad({ ...second, angle_strategy: "cost_value" })]).join(" "))
      .toMatch(/carry a different angle_strategy/);
  });

  it("catches an angle whose ads state different buyer reasons", () => {
    expect(check([ad(), ad({ ...second, buyer_reason: "they want status" })]).join(" "))
      .toMatch(/state a different buyer_reason/);
  });

  // Position is identity downstream, and the owner is told "Angle 2 runs Ad 3 and Ad 4".
  it("catches an angle split across the list", () => {
    const other = ad({ angle: "Cost", angle_strategy: "cost_value", buyer_reason: "agencies cost more", primary_text: "It costs less than an agency." });
    expect(check([ad(), other, ad(second)]).join(" ")).toMatch(/not next to each other/);
  });
});

describe("what the owner cannot see for themselves", () => {
  // Two ANGLES on one motivation collapse to one angle key, so no read can separate them.
  it("catches two angles attacking the same motivation", () => {
    const out = check([ad(), ad({ angle: "Also hands off", buyer_reason: "no hours spare", primary_text: "Different words, same case." })]);
    expect(out.join(" ")).toMatch(/both attack time_saving/);
  });

  it("catches an ad claiming an image they never shared", () => {
    expect(check([ad({ creative_source: "owner_reference", asset_id: "nope" })]).join(" "))
      .toMatch(/names asset nope, which they have not shared/);
  });

  it("catches a finished ad with no image behind it", () => {
    expect(check([ad({ creative_source: "owner_asset", asset_id: null })]).join(" "))
      .toMatch(/needs that image's asset_id/);
  });

  it("takes an image they did share", () => {
    expect(check([ad({ creative_source: "owner_asset", asset_id: "a1" })])).toEqual([]);
  });
});

describe("the picture direction is theirs or it is nothing", () => {
  it("keeps a direction the owner actually typed", () => {
    const words = "show the dog lying on it";
    expect(check([ad({ picture_direction: words })], said(`for ad 1 ${words} please`))).toEqual([]);
  });

  // ⚠️ Honored literally at render time. A line Blot wrote here is an ad nobody asked for.
  it("refuses one the owner never said", () => {
    expect(check([ad({ picture_direction: "a sunlit kitchen with the product on the counter" })], said("looks good")).join(" "))
      .toMatch(/not something the owner said/);
  });

  it("is happy with nothing, which is the normal case", () => {
    expect(check([ad({ picture_direction: "" })], said("go ahead"))).toEqual([]);
  });

  /**
   * ⚠️ THE ROUND TRIP THE ASSETS STEP NOW OPENS. That step asks, in bold, whether there
   * is anything they want the picture to show — and an answer is only worth asking for if
   * it survives this gate and reaches the art director.
   *
   * The owner's real words, 2026-09-24, testing it by hand: "on the right, generate an ad
   * for a coffee bean for me, on the left say 123". Copied verbatim onto the ad it belongs
   * to, it passes, and `draftCreatives` hands it to the art director as `userScene`, where
   * it lands in [THE USER ASKED FOR THIS — NON-NEGOTIABLE] and outranks the register.
   *
   * If this ever fails, the new question is a question into the void.
   */
  it("carries a composition the owner asked for at the assets step", () => {
    const words = "on the right, generate an ad for a coffee bean for me, on the left say 123";
    expect(check([ad({ picture_direction: words })], said(words))).toEqual([]);
  });

  /**
   * ⚠️ AND PER AD, NOT ACROSS THE SET. One answer at the assets step is about one
   * picture; pasting it onto every ad would return the same shot three times, which is the
   * defect the register rotation exists to prevent.
   */
  it("leaves the ads they said nothing about alone", () => {
    const words = "put the app on a phone on the right, headline on the left";
    const errs = check([ad({ picture_direction: words }), ad({ picture_direction: "" })], said(words));
    expect(errs).toEqual([]);
  });
});

/**
 * ⚠️ A NOTE, NEVER A REFUSAL (feedback_no_hard_blocks). The owner has the final say on
 * their own campaign and Blot is allowed to argue for a bigger set; what it is not allowed
 * to do is ship one over the ceiling in silence. Dogfooded 2026-09-21: six ads on $50 a
 * day, and the message never mentioned the budget at all.
 */
describe("a set bigger than the budget can read", () => {
  const priced = {
    intake: { daily_budget_cents: 5000, currency: "USD", goal: "free signups" },
    sections: { economics: { priced: true, leads_likely: true, options: [{ priced: true, objective: "LEADS", result_noun: "lead", projected: { cents: 9400 } }] } },
  };

  /**
   * ⚠️ IT ASKS FOR THE HALF ONLY BLOT HAS. The message itself now says the set goes over
   * and what that costs the read — capacityLine renders both from the same array the
   * count comes from. What it cannot render is why the extra ad was worth it, so that is
   * what this asks for, and it has to land in `opening` because everything else Blot
   * types on a recording turn is discarded.
   */
  it("names the overage and asks for the reason, or a smaller set", () => {
    const note = overCapacity(priced, 6);
    expect(note).toContain("You wrote 6 ads and this budget reads about 2");
    expect(note).toContain("in your `opening`");
    expect(note).toContain("call propose_ad_angles again with a smaller set");
    // The message says this part; asking Blot to say it again would double it.
    expect(note).not.toContain("realistically funds");
  });

  /**
   * ⚠️ TWO CODE-RENDERED LINES MUST NOT CONTRADICT EACH OTHER. Live 2026-09-21: the
   * document opened "$50 a day realistically funds about 2 ads... more than 2 would leave
   * every ad short of a single lead" and the block one line below was headed "The 3 ads
   * we'll test". Both came from the same record.
   */
  it("reconciles the budget line with the set that was actually written", () => {
    expect(capacityLine(priced, 2)).toContain("realistically funds about 2 ads");
    const over = capacityLine(priced, 3);
    expect(over).toContain("reads about 2 ads cleanly, and this set has 3");
    // What it costs the read, in arithmetic the owner can check: $50 x 7 / 3.
    expect(over).toContain("$116.67");
    expect(over).not.toContain("realistically funds");
  });

  // No budget to size against means no ceiling anyone can stand behind, and nothing said.
  it("says nothing when there is no budget", () => {
    expect(capacityLine({ intake: {} }, 3)).toBe("");
  });

  const three = [
    ad(),
    ad({ angle: "Cost", angle_strategy: "cost_value", buyer_reason: "cheaper", primary_text: "Less than an agency." }),
    ad({ angle: "Proof", angle_strategy: "social_proof", buyer_reason: "others did it", primary_text: "Four hundred founders run theirs on it." }),
  ];

  /**
   * ⚠️ GOING OVER IS ALLOWED; GOING OVER IN SILENCE IS NOT. This was a line in the brief
   * asking Blot to say so in its message — which stopped being possible when the message
   * became assembled. Live 2026-09-22: three ads on a two-ad budget, under an opening that
   * argued for two, and nothing anywhere saying why the third earned its share.
   */
  it("refuses an over-large set that comes with no reason, and takes it with one", () => {
    const silent = checkAngles({ ads: three, research: priced, transcript: [] });
    expect(silent.join(" ")).toContain("over_ceiling_reason");
    // ⚠️ AND IT SAYS WHAT A REASON HAS TO ARGUE. The live failure was a reason that
    // described how four ads were distributed and never said why four beat two, so the
    // demand is for the trade itself: the extra ad against the read it costs.
    expect(silent.join(" ")).toContain("worth more than the ad it makes unreadable");

    const spoken = checkAngles({
      ads: three, research: priced, transcript: [],
      overCeilingReason: "The third ad is the only one testing proof, and it is the argument I'd back.",
    });
    expect(spoken).toEqual([]);
  });

  /**
   * ⚠️ IT BLOCKS BLOT, NEVER THE OWNER'S CHOICE. The set is accepted the moment a reason
   * comes with it, whatever the reason says — this is not a ceiling anyone has to argue
   * past (feedback_no_hard_blocks), it is a receipt.
   */
  it("does not refuse a set inside the ceiling, reason or no reason", () => {
    const two = three.slice(0, 2);
    expect(checkAngles({ ads: two, research: priced, transcript: [] })).toEqual([]);
    expect(checkAngles({ ads: two, research: priced, transcript: [], overCeilingReason: null })).toEqual([]);
  });

  it("is silent when the set fits, and when there is no budget to size against", () => {
    expect(overCapacity(priced, 2)).toBeNull();
    expect(overCapacity({ intake: {} }, 6)).toBeNull();
  });
});

/**
 * ⚠️ THE STEP THAT WRITES THE COPY HAD NO LENGTH RULE. META_LIMITS has been the single
 * source of truth since an owner ruled "all text generated should fit within the screen
 * showing", and the creative phase enforces it — but the chat path writes `primary_text`
 * straight onto the ad through `agreed_copy`, and nothing here measured it. Live
 * 2026-09-21: 367 characters against a 125-character cut, so two thirds of the argument
 * sat behind "See more".
 */
describe("copy Meta would cut off", () => {
  const long = "x".repeat(126);

  it("sends back primary text past the point Meta stops showing it", () => {
    expect(check([ad({ primary_text: long })]).join(" "))
      .toMatch(/primary text on Ad 1 \(126\) is longer than the 125 characters/);
  });

  it("sends back a headline past its own cut", () => {
    expect(check([ad({ headline: "y".repeat(41) })]).join(" ")).toMatch(/headline on Ad 1 \(41\)/);
  });

  /**
   * ⚠️ THE DESCRIPTION IS AGREED HERE NOW, so it is measured here too. It used to be the
   * one line of the ad written by a different pass at a different time — one ad argued by
   * two minds, with the owner approving two thirds of what shipped.
   */
  it("sends back a description past the point it is cut off", () => {
    expect(check([ad({ description: "z".repeat(28) })]).join(" ")).toMatch(/description on Ad 1 \(28\)/);
  });

  // display_max, not api_max: the ad ships either way, which is exactly why the
  // shippable limit never caught this. The number that matters is where a person
  // stops being able to read it.
  it("takes copy that fits", () => {
    expect(check([ad({ primary_text: "x".repeat(125), headline: "y".repeat(40) })])).toEqual([]);
  });

  // Every over-long ad is named at once, so one revision fixes the set.
  it("names every ad that is over, not just the first", () => {
    const out = check([
      ad({ primary_text: long }),
      ad({ angle: "Cost", angle_strategy: "cost_value", buyer_reason: "cheaper", primary_text: long }),
    ]).join(" ");
    expect(out).toContain("Ad 1 (126), Ad 2 (126)");
  });
});

/**
 * ⚠️ A TOOL RESULT IS THE ONLY CHANNEL A TURN HAS TO ITS OWN WORK. [ADS] carries the set
 * for every LATER turn, but it is built from the record at the TOP of a turn, before this
 * tool has written one — so on the single turn where the owner first reads these ads, it
 * is empty. Live 2026-09-21: the pictures came back as `pictures_drafted: 2` and the
 * message described each one in a sentence with no prompt at all, which is agreement
 * collected for an instruction nobody had read.
 */
/**
 * ⚠️ THE MESSAGE IS WRITTEN FROM THE RESULT, NOT FROM THE DRAFT. Live 2026-09-21,
 * conversation 3ba770a8: `checkLengths` rejected a 172-character primary text, Blot
 * shortened it to 112 to get the set recorded — and then wrote the owner's message from
 * its own first draft. The owner read the 172-character version, said "looks good build
 * it", and approved an ad that existed nowhere. So every field the message prints comes
 * back here, verbatim, grouped exactly as it must be read.
 */
/**
 * ⚠️ THE ANGLE NAMES THE ARGUMENT; THE HOOK IS ONE EXECUTION OF IT. Live 2026-09-21: angle
 * "$500 spent, zero sales" and hook "$500 spent. Zero sales." The label was copied off the
 * hook, so the set carried three hooks and no record of what any of them argued — and the
 * owner read the same words twice, one line apart, in the message.
 */
describe("an angle copied from its own hook", () => {
  it("is sent back, naming the ad", () => {
    const [err] = check([ad({ angle: "$500 spent, zero sales", hook: "$500 spent. Zero sales." })]);
    expect(err).toContain("Ad 1");
    expect(err).toContain("its angle word for word");
  });

  /**
   * ⚠️ EXACT MATCH ONLY, once punctuation and case are set aside. A hook that echoes its
   * angle in different words is a good hook, and a fuzzy rule would reject sets for being
   * on-message — which is the whole idea of an angle.
   */
  it("leaves a hook that merely echoes its angle alone", () => {
    expect(check([ad({ angle: "Hands off", hook: "Your ads shouldn't need you" })])).toEqual([]);
    expect(check([ad({ angle: "Never re-brief again", hook: "Tired of re-briefing every new Meta campaign?" })])).toEqual([]);
  });

  it("is not confused by an angle nobody filled in", () => {
    expect(check([ad({ angle: "Hands off", hook: "Your ads shouldn't need you" })])).toEqual([]);
  });
});

describe("what comes back to write the message from", () => {
  const two = [ad(), ad({ angle: "Cost", angle_strategy: "cost_value", buyer_reason: "agencies cost more", primary_text: "It costs less than an agency." })];
  const drafts = {
    0: { overlay_text: "Set it and forget it", image_prompt: "A quiet desk at dawn, one screen lit." },
    1: { overlay_text: null, image_prompt: "A price tag beside an invoice." },
  };
  const out = (ads = two, d = drafts) => anglesResult({ record: { current: 1 }, ads, drafts: d, research });

  it("hands back each angle with its ads whole, in reading order", () => {
    expect(out().angles).toEqual([
      {
        angle: "Hands off",
        why_this_buyer_acts: "no time",
        ads: [{
          ad: "Ad 1",
          hook: "Your ads shouldn't need you",
          primary_text: "Blot runs them for you every day.",
          headline: "Ads that run themselves",
          description: "Free for 7 days",
          picture: { words_on_the_picture: "Set it and forget it", image_prompt: "A quiet desk at dawn, one screen lit." },
        }],
      },
      {
        angle: "Cost",
        why_this_buyer_acts: "agencies cost more",
        ads: [{
          ad: "Ad 2",
          hook: "Your ads shouldn't need you",
          primary_text: "It costs less than an agency.",
          headline: "Ads that run themselves",
          description: "Free for 7 days",
          picture: { words_on_the_picture: null, image_prompt: "A price tag beside an invoice." },
        }],
      },
    ]);
  });

  // The owner reads the set assembled from the record (renderAdsDocument), and runBlot
  // discards what Blot types on this turn. Asking it to print the ads bought minutes of
  // Opus output nobody saw.
  it("tells Blot not to print the set it just recorded", () => {
    const say = out().say_to_user;
    expect(say).toContain("do not print the ads");
    expect(say).not.toMatch(/in full in a fenced block/);
  });

  // An ad whose draft failed is art-directed at render time. Saying so is what stops the
  // message inventing a prompt for a picture nobody has designed yet.
  it("says plainly when an ad has no prompt to show", () => {
    const partial = out(two, { 0: drafts[0] });
    expect(partial.angles[1].ads[0].picture).toContain("do not write one");
  });

  /**
   * ⚠️ THEIR OWN FINISHED AD HAS NOTHING TO DIRECT. The file ships as it is, so there is
   * no shot to design and no prompt to approve — a drafted one would be a prompt for a
   * picture that is never made.
   */
  it("leaves their own finished ad with no prompt at all", () => {
    const mine = [ad({ creative_source: "owner_asset", asset_id: "a1" }), ad({ angle: "Cost", angle_strategy: "cost_value", buyer_reason: "agencies cost more", primary_text: "It costs less than an agency." })];
    const r = out(mine, { 1: drafts[1] });
    expect(r.angles[0].ads[0].picture).toContain("running exactly as it is");
    expect(r.runs_their_own).toBe("Ad 1");
  });
});

/**
 * ⚠️ THE BRAND KIT IS WHERE EVERY DOGFOOD'S ANGLES WERE COMING FROM. Traced 2026-09-22
 * across five runs — every angle mapped to a pain point or a voice example, in its own
 * wording. The brief had said "the brand kit is evidence, not a menu of angles" since
 * 2026-09-21 and it changed nothing, because the list is right there and it is a good
 * list. An instruction competing with its own context loses; this file has learned that
 * three separate times now.
 */
describe("an angle in the brand kit's own words", () => {
  const kit = {
    sections: {
      brand: {
        buyer: { pain_points: ["Spending money on Meta ads with no sales — $500 spent, no conversions", "Not knowing when to scale, pause, or kill an ad"] },
        voice: { examples: ["An entire marketing team, One AI chat.", "No need to re-brief each time, and no AI slop."] },
        business: { name: "Blot", value_props: ["Automates Meta ads planning, building, and management"] },
      },
    },
  };
  const lifted = (over) => echoesBrandKit([ad(over)], kit);

  // The four that actually shipped, each traced back to the line it came from.
  it.each([
    ["The whole marketing team, in one chat", "An entire marketing team"],
    ["$500 spent, zero sales", "$500 spent, no conversions"],
    ["Know when to kill", "scale, pause, or kill"],
  ])("sends back %s", (angle, source) => {
    const [err] = lifted({ angle });
    expect(err, angle).toContain("brand kit's own line back again");
    expect(err).toContain(source.split(",")[0]);
  });

  it("catches it in a hook as well as an angle label", () => {
    expect(lifted({ hook: "An entire marketing team, one AI chat" })[0]).toContain("hook is the brand kit's own line");
  });

  /**
   * ⚠️ AND IN THE HEADLINE. With angle and hook checked, the next run put the kit's line
   * there instead: "Your whole ad team, one AI chat" against "An entire marketing team,
   * One AI chat." The copy does not stop being a copy because it moved down the ad.
   */
  it("catches it in the headline it moved to", () => {
    expect(lifted({ headline: "Your whole ad team, one AI chat" })[0]).toContain("headline is the brand kit's own line");
  });

  // Not primary_text: that is where brand language belongs, and it is the one field long
  // enough to say the same thing a second way without it being a transcription.
  it("leaves the primary text to carry brand language", () => {
    expect(lifted({ primary_text: "An entire marketing team, one AI chat, and no AI slop." })).toEqual([]);
  });

  /**
   * ⚠️ IT CATCHES THE WORDING, NOT THE SUBJECT. An angle about the $500 pain is a fine
   * angle — the pain is real and the owner wrote it down because it matters. What is not
   * fine is the label being the pain point's own sentence. A fuzzy rule here would reject
   * sets for being on-message, which is the whole idea of an angle.
   */
  it("lets an angle cover the same ground in its own words", () => {
    expect(lifted({ angle: "Stop the bleed before it starts", hook: "You have already paid for the lesson." })).toEqual([]);
    expect(lifted({ angle: "Hands off", hook: "Your ads shouldn't need you" })).toEqual([]);
  });

  it("says nothing when there is no kit to copy from", () => {
    expect(echoesBrandKit([ad()], {})).toEqual([]);
    expect(echoesBrandKit([ad()], { sections: { brand: {} } })).toEqual([]);
  });

  /**
   * ⚠️ THE TAGLINE AND THE VALUE PROPS ARE NOT LINES TO BE CAUGHT COPYING (2026-09-23).
   *
   * A tagline is the shortest true sentence about what the product does. Blot's is "The AI
   * agent for founders running Meta Ads", which stems to {ai, agent, founder, run, meta,
   * ad} — so any honest line naming the mechanism shares three words with it and hit the
   * threshold exactly. The whole mechanism half of the angle space was being rejected as a
   * copy, on an account whose first value prop is that it automates Meta ad campaigns.
   */
  const withTagline = {
    sections: {
      brand: {
        ...kit.sections.brand,
        business: { ...kit.sections.brand.business, tagline: "The AI agent for founders running Meta Ads" },
      },
    },
  };

  it("lets an ad say what the product is, in the tagline's own territory", () => {
    expect(echoesBrandKit([ad({ hook: "AI that runs your Meta ads" })], withTagline)).toEqual([]);
    expect(echoesBrandKit([ad({ headline: "AI to automate your Meta ads" })], withTagline)).toEqual([]);
    expect(echoesBrandKit([ad({ angle: "An AI agent runs the Meta ads" })], withTagline)).toEqual([]);
  });

  it("lets an ad name the mechanism the value props name", () => {
    expect(echoesBrandKit([ad({ hook: "Automates Meta ads planning, building, and management" })], kit)).toEqual([]);
  });

  /**
   * The pain points and the voice examples are still the menu this check was written for,
   * so widening it for the product's own name must not quietly widen it for those.
   */
  it("still catches a pain point and a voice example", () => {
    expect(echoesBrandKit([ad({ angle: "$500 spent, zero sales" })], withTagline)[0])
      .toContain("brand kit's own line back again");
    expect(echoesBrandKit([ad({ hook: "An entire marketing team, one AI chat" })], withTagline)[0])
      .toContain("brand kit's own line");
  });
});

/**
 * ⚠️ AN AD A COLD READER CANNOT IDENTIFY IS AN AD THAT SOLD NOTHING. Live 2026-09-22, the
 * whole set: "You're the strategist, the media buyer, and the creative team." / "$500
 * spent. Zero sales." — and one primary text, "Strategy, creative, and optimization in one
 * chat that learns your business", that never names the product at all. A founder
 * scrolling past has no idea what is being sold.
 */
describe("an ad that never says what the thing is", () => {
  // The price is on the record because in production it always is, and these ads quote
  // it — `inventedFigures` reads the same record. Stored "$59.00", written "$59/mo".
  const named = { sections: { brand: { business: { name: "Blot" } }, product: { price_display: "$59.00" } } };
  const check1 = (over) => checkAngles({ ads: [ad(over)], research: named, transcript: [] });

  it("is sent back, naming what it left out", () => {
    const [err] = check1({ primary_text: "Strategy, creative, and optimization in one chat that learns your business.", headline: "Agency work, $59/mo" });
    expect(err).toContain("Ad 1 never names Blot");
    expect(err).toContain("say what Blot is and what it does for them");
  });

  it("takes it in the primary text or in the headline", () => {
    expect(check1({ primary_text: "Blot plans, builds and runs your Meta campaigns.", headline: "An ad team for $59/mo" })).toEqual([]);
    expect(check1({ primary_text: "Plans, builds and runs your Meta campaigns.", headline: "Blot, for $59/mo" })).toEqual([]);
  });

  // Nothing to check against is not a failure: a business with no name on file still ships.
  it("says nothing when there is no name on file", () => {
    expect(checkAngles({ ads: [ad()], research: { sections: { brand: {} } }, transcript: [] })).toEqual([]);
  });
});

/**
 * ⚠️ WORDS TO AVOID ARE AN INSTRUCTION, NOT A FACT, AND NOTHING WAS READING THEM. The
 * owner typed `voice.words_to_avoid` to say "not in my ads", and it reached the model as
 * one line in a rendered block among dozens. Live 2026-09-22: "Blot reads your campaign,
 * page and numbers, then tells you what to scale, kill or fix. No guesswork." against a
 * list whose second entry is "Guesswork".
 */
describe("a word the owner said not to use", () => {
  const voiced = { sections: { brand: { business: { name: "Blot" }, voice: { words_to_avoid: ["Guesswork", "Slow", "Maybe"] } } } };
  const check1 = (over) => checkAngles({ ads: [ad({ primary_text: "Blot runs your ads.", ...over })], research: voiced, transcript: [] });

  it("is sent back, naming the word and whose rule it is", () => {
    const [err] = check1({ primary_text: "Blot reads your numbers and tells you what to fix. No guesswork." });
    expect(err).toContain('"Guesswork"');
    expect(err).toContain("the owner listed under words to avoid");
  });

  it("reads every line of the ad, not only the body", () => {
    expect(check1({ headline: "Maybe this works" })[0]).toContain('"Maybe"');
    expect(check1({ description: "Slow no more" })[0]).toContain('"Slow"');
  });

  /**
   * ⚠️ WHOLE WORDS. Banning a substring fails a set for a word the owner never objected
   * to — "slower" is not "slow", and rejecting it would be the rule inventing itself.
   */
  it("does not fire on a longer word that merely contains one", () => {
    expect(check1({ primary_text: "Blot makes slower accounts profitable." })).toEqual([]);
  });

  it("says nothing when the owner listed none", () => {
    expect(checkAngles({ ads: [ad()], research: { sections: { brand: { business: { name: "Blot" } } } }, transcript: [] })).toEqual([]);
  });
});

/**
 * ⚠️ ENFORCED WHERE THE COPY IS WRITTEN, because the renderer must not touch it. An em
 * dash rewritten between the record and the screen is an owner approving one sentence and
 * Meta running another — caught by the scenario harness 2026-09-22, where `clean()` turned
 * "thousands for — you approve each one" into "thousands for. You approve each one."
 */
describe("punctuation that reads as written by a machine", () => {
  const plain = { sections: { brand: { business: { name: "Blot" } } } };
  const check1 = (over) => checkAngles({ ads: [ad({ primary_text: "Blot runs your ads.", ...over })], research: plain, transcript: [] });

  it("sends back an em dash or a semicolon in the copy that will run", () => {
    expect(check1({ primary_text: "Blot runs your ads — you approve each one." })[0]).toContain("em dash or a semicolon");
    expect(check1({ headline: "Blot runs it; you approve" })[0]).toContain("headline");
    expect(check1({ hook: "Scale it — or kill it?" })[0]).toContain("hook");
  });

  it("names every field that has one, so one call fixes them all", () => {
    const [err] = check1({ hook: "A — B", headline: "Blot — C" });
    expect(err).toContain("hook and headline");
  });

  it("is happy with ordinary punctuation", () => {
    expect(check1({ primary_text: "Blot runs your ads. You approve every move, every time." })).toEqual([]);
  });
});
