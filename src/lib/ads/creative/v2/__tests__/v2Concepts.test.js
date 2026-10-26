import { describe, it, expect, afterEach } from "vitest";
import { creativeV2On, isV2 } from "../flag";
import { adIdeaSchema, typedIdeasInputSchema } from "../ideaSchema";
import { ideasToOptions, ideasToAdditions } from "../ideasToMenu";
import { renderClientBlock } from "@/lib/ads/campaignFlow/prompt/renderClientBlock";
import { checkV2Concepts, checkAdCopy, quotedInPicture } from "@/lib/ads/campaignFlow/strategy/checkAdCopy";
import { renderPhaseBrief, renderAdWriterBrief } from "@/lib/ads/campaignFlow/prompt/phaseBrief";
import { PHASES } from "@/lib/ads/campaignFlow/phase";
import { renderAngleOptionsDocument } from "@/lib/ads/campaignFlow/prompt/renderAngleOptionsDocument";
import { menuConcepts } from "@/lib/ads/campaignFlow/angles/menuPicks";
import { pickBlock } from "@/lib/ads/campaignFlow/prompt/pickBlock";
import { renderConceptsBlock } from "@/lib/ads/campaignFlow/prompt/renderConceptsBlock";
import { adsFromConcepts } from "@/lib/ads/campaignFlow/strategy/adsFromConcepts";

const design = { format: "chat_demo", picture: "A founder asks why their cost per sale went up and gets a plain answer.", render: "designed", photo: null };
const idea = (over = {}) => ({
  who: "solo founder", feel: "I can't tell which ad to kill", awareness: "problem_aware", argument: "Straight answers", why: "They want a call, not a chart.",
  format: "chat demo", why_it_stops: "It answers the question they ask every morning.", picture: design.picture, on_image_words: "",
  build: "layout", image_prompt: null, photo: null, headline: "A straight answer, not a dashboard", primary_text: "Ask Blot about your ads and get a plain answer.",
  description: "Free for 7 days", cta: "SIGN_UP", kind: "chat_demo", hook_type: "question", offer: "none", ...over,
});
const concept = (over = {}) => ({
  hook: "", idea: "Founders who live in Ads Manager.", design,
  draft: { headline: "A straight answer, not a dashboard", primary_text: "Ask Blot about your ads and get a plain answer.", description: "Free for 7 days", cta: "SIGN_UP" },
  tags: { speaks_to: "solo founder", picture: "chat_demo", hook_type: "question", offer: "none" },
  ...over,
});

describe("creative v2 flag", () => {
  const before = process.env.CREATIVE_V2;
  afterEach(() => { process.env.CREATIVE_V2 = before; });

  it("is on for everyone, and off only when switched off", () => {
    delete process.env.CREATIVE_V2;
    expect(creativeV2On("u1")).toBe(true);
    process.env.CREATIVE_V2 = "off";
    expect(creativeV2On("u1")).toBe(false);
  });

  it("marks a concept v2 only when it carries a picture", () => {
    expect(isV2(concept())).toBe(true);
    expect(isV2({ hook: "x" })).toBe(false);
  });
});

describe("v2 concept", () => {
  it("parses a whole ad, words on the picture allowed to be empty", () => {
    expect(adIdeaSchema.safeParse(idea()).success).toBe(true);
  });

  it("groups the flat ads under their arguments, in the order each first appears", () => {
    const options = ideasToOptions([idea(), idea({ argument: "No retainer", on_image_words: "No retainer." }), idea({ argument: "straight  answers" })]);
    expect(options.map((o) => o.label)).toEqual(["Straight answers", "No retainer"]);
    expect(options[0].concepts).toHaveLength(2);
    expect(options[0].concepts[0]).toMatchObject({ hook: "", design: { format: "chat demo", render: "designed" }, draft: { cta: "SIGN_UP" }, tags: { picture: "chat_demo", speaks_to: "solo founder" } });
    expect(options[0]).toMatchObject({ buyer_reason: "They want a call, not a chart.", awareness: "problem_aware", angle_strategy: null });
    expect(ideasToOptions([idea({ kind: "Chat Demo", hook_type: "bold claim", offer: "a free trial" })])[0].concepts[0].tags).toMatchObject({ picture: "chat_demo", hook_type: "bold_claim", offer: "none" });
    // A button or stage off Meta's lists never fails the menu: the button falls back at the build.
    const offList = ideasToOptions([idea({ cta: "CALL_NOW", awareness: "kinda aware", render: "Designed" })])[0];
    expect(offList.concepts[0].draft.cta).toBeNull();
    expect(offList.concepts[0].design.render).toBe("designed");
    expect(offList.awareness).toBeNull();
    // A picture build carries its prompt to the renderer; one with no prompt is laid out.
    expect(ideasToOptions([idea({ build: "picture", image_prompt: "A cup on a porch." })])[0].concepts[0].design).toMatchObject({ build: "picture", render: "picture", image_prompt: "A cup on a porch." });
    expect(ideasToOptions([idea({ build: "picture", image_prompt: null })])[0].concepts[0].design).toMatchObject({ build: "layout", render: "designed", image_prompt: null });
    expect(ideasToOptions([idea({ cta: "book now" })])[0].concepts[0].draft.cta).toBe("BOOK_NOW");
    const more = ideasToAdditions([idea(), idea({ argument: "New one" })], ["Straight answers"]);
    expect(more.newAngles.map((a) => a.label)).toEqual(["New one"]);
    expect(more.concepts.map((c) => c.angle)).toEqual(["Straight answers", "New one"]);
  });

  it("lets the picture carry the words it needs, and holds the drafts to the truth checks (owner call 2026-10-11)", () => {
    const research = { sections: { product: { price: "$79" }, brand: { voice: { words_to_avoid: ["guesswork"] } } } };
    const faults = checkV2Concepts([
      concept({ id: "1", angle: "A", hook: "one two three four five six seven eight nine" }),
      concept({ id: "2", angle: "B", draft: { headline: "No guesswork", primary_text: "Agencies charge $4,000. Not us." } }),
    ], research);
    expect(faults.some((f) => f.startsWith("1 puts 9 words"))).toBe(false);
    expect(faults.some((f) => f.includes("guesswork"))).toBe(true);
    expect(faults.some((f) => f.includes('"$4,000"'))).toBe(true);
  });

  it("holds numbers drawn inside the picture to the truth, and only those", () => {
    const research = { sections: { product: { price: "$79" } } };
    const inPicture = (picture) => concept({ id: "10", design: { ...design, picture } });
    const invented = (c) => checkV2Concepts([c], research).some((f) => f.includes("nothing about this business says that number"));
    expect(invented(inPicture("A card with rows: 'Watching spend', 'Suggested $20/day shift'."))).toBe(true);
    expect(invented(inPicture("A price card reading $79 a month."))).toBe(false);
  });

  it("refuses a rate nothing on file gives, and a customer's words without quote marks", () => {
    const research = { sections: { facts: { count: 2, how_it_works: ["40 edited images and 6 vertical videos back in 7 days."], customer_words: ["Our last contractor disappeared for two weeks mid-job. Harbor showed up every single day."] } } };
    const faults = (draft) => checkV2Concepts([concept({ id: "18", draft: { headline: "h", description: "d", ...draft } })], research);
    expect(faults({ primary_text: "Get 6 vertical videos a day." }).some((f) => f.includes("6 per day"))).toBe(true);
    expect(faults({ primary_text: "Blot is $79 a month. 6 videos in 7 days." }).some((f) => f.includes("per "))).toBe(false);
    expect(faults({ primary_text: "Our last contractor disappeared for two weeks. Not here." }).some((f) => f.includes("without quotation marks"))).toBe(true);
    expect(faults({ primary_text: '"Our last contractor disappeared for two weeks mid-job." We show up daily.' }).some((f) => f.includes("without quotation marks"))).toBe(false);
  });

  it("refuses a board whose photo is one shot", () => {
    const board = (photo) => checkV2Concepts([concept({ id: "19", design: { ...design, picture: "One product photo turning into a board of 20 ads.", photo } })], {})
      .some((f) => f.includes("photo is one shot"));
    expect(board("A single studio shot of a skincare bottle.")).toBe(true);
    expect(board("A plain shot of the bottle beside a grid of 20 different shots of it.")).toBe(false);
    expect(checkV2Concepts([concept({ id: "23", design: { ...design, picture: "One photo in, a board of 20 ad creatives out.", photo: null } })], {}).some((f) => f.includes("has no photo"))).toBe(true);
    expect(checkV2Concepts([concept({ id: "24", design: { ...design, picture: "A grid comparing the agency and Blot, row by row.", photo: null } })], {}).some((f) => f.includes("has no photo"))).toBe(false);
  });

  it("refuses a comparison whose photo shows one side, and a count spelled out that nothing gives", () => {
    const one = (picture, photo) => checkV2Concepts([concept({ id: "21", design: { ...design, picture, photo } })], {}).some((f) => f.includes("its photo shows one"));
    expect(one("Their shoe vs our shoe, split down the middle.", "The Wool Runner on a white seamless background.")).toBe(true);
    expect(one("Left: a dull shot. Right: the same bottle, shot for ads.", "One photograph holding both shots of the bottle, side by side.")).toBe(false);
    const research = { sections: { facts: { count: 1, how_it_works: ["One crew does the whole job in 6 to 8 weeks."] } } };
    const spelled = (primary_text) => checkV2Concepts([concept({ id: "22", draft: { headline: "h", primary_text, description: "d" } })], research).some((f) => f.includes("a count nothing"));
    expect(spelled("One crew vs five subcontractors.")).toBe(true);
    expect(spelled("One crew, done in six to eight weeks.")).toBe(false);
  });

  it("refuses copy Meta would cut off, on the concept itself", () => {
    const long = "x".repeat(126);
    const faults = checkV2Concepts([concept({ id: "16", draft: { headline: "h".repeat(41), primary_text: long, description: "d".repeat(28) } })], {});
    expect(faults.filter((f) => f.includes("shows before cutting it off"))).toHaveLength(3);
    expect(checkV2Concepts([concept({ id: "17", draft: { headline: "Short", primary_text: "Short and whole.", description: "Fits" } })], {}).some((f) => f.includes("cutting it off"))).toBe(false);
  });

  it("holds a quotation to the customer's exact words", () => {
    const real = "We actually got rejected from all the agencies because our ad spend was too little. We decided to try Blot. It was slow at first, but after 2 months, we hit 2.5x ROAS.";
    const research = { sections: { facts: { count: 1, customer_words: [real] } } };
    const quoted = (primary_text) => checkV2Concepts([concept({ id: "14", draft: { headline: "h", primary_text, description: "d" } })], research)
      .some((f) => f.includes("not word for word"));
    expect(quoted('"We got rejected from all the agencies because our ad spend was too little. After 2 months on Blot, we hit 2.5x ROAS."')).toBe(true);
    expect(quoted('"We actually got rejected from all the agencies because our ad spend was too little... after 2 months, we hit 2.5x ROAS."')).toBe(false);
    expect(quoted('“It was slow at first, but after 2 months, we hit 2.5x ROAS.”')).toBe(false);
    expect(checkV2Concepts([concept({ id: "15", draft: { headline: "h", primary_text: '"Anything at all goes here."', description: "d" } })], {}).some((f) => f.includes("not word for word"))).toBe(false);
  });

  it("refuses copy in a customer's voice outside a real quote", () => {
    const voiced = (primary_text) => checkV2Concepts([concept({ id: "13", draft: { headline: "h", primary_text, description: "d" } })], {})
      .some((f) => f.includes("as a customer would"));
    expect(voiced("By noon my old sneakers feel like an oven. These don't.")).toBe(true);
    expect(voiced('"I got a photo every evening." We text one after every workday.')).toBe(false);
    expect(voiced("Your feet stay cool. We list the footprint on every page.")).toBe(false);
    expect(checkV2Concepts([concept({ id: "20", hook: "Build me a campaign for leads", draft: { headline: "h", primary_text: "Ask Blot.", description: "d" } })], {}).some((f) => f.includes("as a customer would"))).toBe(false);
  });

  it("refuses a spend threshold the product being sold does not reach", () => {
    const shoe = { sections: { product: { price_display: "$98" } } };
    const close = (primary_text) => checkV2Concepts([concept({ id: "12", draft: { headline: "h", primary_text, description: "d" } })], shoe)
      .some((f) => f.includes("a buyer of it does not get that"));
    expect(close("Free shipping on orders over $100.")).toBe(true);
    expect(close("Free shipping on orders over $50.")).toBe(false);
    expect(close("Soft wool, no break-in.")).toBe(false);
  });

  it("refuses a dash in the words a picture quotes, never in its note to the designer", () => {
    const dashed = (picture) => checkV2Concepts([concept({ id: "11", design: { ...design, picture } })], {})
      .some((f) => f.includes("words inside the picture"));
    expect(quotedInPicture("A thread: 'Day 12 — cabinets in', 'Day 13, counters'.")).toBe("Day 12 — cabinets in\nDay 13, counters");
    expect(quotedInPicture("A screen reading 'Updated for Meta's changes — current.' Simple.")).toBe("Updated for Meta's changes — current.");
    expect(dashed("A thread: 'Day 12 — cabinets in', 'Day 13 — counters'.")).toBe(true);
    expect(dashed("A split image — left cluttered; right a calm screen reading 'All current.'")).toBe(false);
  });

  it("refuses nothing on taste: sameness, grounds and openings are the brief's to steer", () => {
    const saas = { sections: { brand: { business: { name: "Blot", industry: "Technology & SaaS", description: "An AI agent that runs Meta ads for founders." } } } };
    const same = ["Blot runs your Meta ads by message", "Blot runs your Meta ads as you build", "Blot runs your Meta ads while you sleep"]
      .map((hook, i) => concept({ id: String(i + 1), hook, design: { ...design, format: "big_number", ground: "#9D7FD4" }, draft: { headline: "No retainer", primary_text: "p", description: "d" } }));
    expect(checkV2Concepts(same, saas)).toEqual([]);
  });
});

describe("v2 concepts through the flow", () => {
  const options = [{ label: "Straight answers", concepts: [concept(), concept({ hook: "Why is my CPA up?" })] }];

  it("keeps design and draft on the menu, and shows the copy and the picture under the line", () => {
    const concepts = menuConcepts(options);
    expect(concepts[0].design).toEqual(design);
    const block = pickBlock({ concepts, flat: true });
    expect(block).toContain("A straight answer, not a dashboard");
    expect(block).toContain("a chat demo: A founder asks");
    // With words on the picture, the row carries the headline and primary text beneath them.
    expect(block).toContain("A straight answer, not a dashboard · Ask Blot about your ads and get a plain answer.");
  });

  it("hands the build the drafted copy and never a headline for a wordless picture", () => {
    const concepts = menuConcepts(options);
    const text = renderConceptsBlock({ concepts: { current: 1, versions: [{ n: 1, concepts }], chosen: concepts, chosen_at: "t", chosen_version: 1, version: 1 } });
    expect(text).toContain("drafted headline: \"A straight answer, not a dashboard\"");
    expect(text).toContain("words on it: none");
    const { ads } = adsFromConcepts({
      concepts,
      angles: [{ label: "Straight answers" }],
      written: concepts.map((c) => ({ concept_id: c.id, primary_text: "p", headline: "Headline", description: "d" })),
    });
    expect(ads[0].hook).toBe("");
    expect(ads[0].design).toEqual(design);
    expect(ads[1].hook).toBe("Why is my CPA up?");
  });
});

describe("the build keeps the concept's copy", () => {
  it("carries the drafted copy in code, so the build writes none for it", () => {
    const concepts = menuConcepts([{ label: "Straight answers", concepts: [concept(), concept({ hook: "Why is my CPA up?" })] }]);
    const record = { current: 1, versions: [{ n: 1, concepts }], chosen: concepts, chosen_at: "t", chosen_version: 1, version: 1 };
    const brief = renderPhaseBrief(PHASES.BUILD, { concepts: record });
    expect(brief).toContain("their copy is carried over as written, so they need no entry in ads");
    expect(brief).not.toContain("The copy opens where the hook leaves off");
    const { ads, fix } = adsFromConcepts({ concepts, angles: [{ label: "Straight answers" }], written: [] });
    expect(fix).toBeUndefined();
    expect(ads[0]).toMatchObject({ headline: "A straight answer, not a dashboard", description: "Free for 7 days", cta: "SIGN_UP" });
    // A line propose_strategy sent back is replaced by the entry Blot writes for it.
    const fixed = adsFromConcepts({ concepts, angles: [{ label: "Straight answers" }], written: [{ concept_id: "2", primary_text: "Shorter.", headline: "H", description: "D" }] });
    expect(fixed.ads[1].primary_text).toBe("Shorter.");
    expect(fixed.ads[0].primary_text).toBe("Ask Blot about your ads and get a plain answer.");
  });

  it("draws a described picture on the v2 road, in the owner's words exactly, with the concept's copy", () => {
    const concepts = menuConcepts([{ label: "Straight answers", concepts: [concept()] }]);
    const images = { choices: [{ concept_id: "1", source: "describe", description: "my dog asleep on the laptop" }] };
    const { ads, fix } = adsFromConcepts({ concepts, angles: [{ label: "Straight answers" }], images, written: [] });
    expect(fix).toBeUndefined();
    expect(ads[0].design.picture).toBe("my dog asleep on the laptop");
    expect(ads[0].design.photo).toBe("my dog asleep on the laptop");
    expect(ads[0].picture_direction).toBeNull();
    expect(ads[0].headline).toBe(concepts[0].draft.headline);
  });

  it("holds a v2 set to facts only at the build", () => {
    const base = { hook: "Blot runs your Meta ads by message", headline: "Stop living in Ads Manager", primary_text: "One message instead of an afternoon of tabs.", design };
    expect(checkAdCopy([{ ...base, description: "Runs your ads by message" }], {})).toEqual([]);
    expect(checkAdCopy([{ ...base, description: "Save 40% today" }], {}).some((f) => f.includes('"40%"'))).toBe(true);
  });
});

describe("the ad-idea brief", () => {
  it("asks for what the budget runs plus two, on the experiment's brief", () => {
    const research = { intake: { daily_budget_cents: 5000 }, sections: {} };
    const brief = renderAdWriterBrief("menu", { research });
    expect(brief).toMatch(/Make \d+ ads and put them up/);
    expect(brief).toContain("Get inside the buyer's head first.");
    // The retired colour menu (a hex ground, an accent), not a layout's "clean designed ground".
    expect(brief).not.toMatch(/#[0-9a-f]{6}|\baccent\b|ground colou?r/i);
  });

  it("has the chat ask for the ads and never write them", () => {
    const research = { intake: { daily_budget_cents: 5000 }, sections: {} };
    const chat = renderPhaseBrief(PHASES.ANGLE_PICK, { research, creativeV2: true });
    expect(chat).toContain("propose_angle_options");
    expect(chat).toContain("owner_asked");
    expect(chat).not.toContain("Get inside the buyer's head first.");
  });

  it("hands the ad step the business as facts, with the page only when no facts were read", () => {
    const brand = { business: { name: "Blot", description: "An AI agent for Meta ads.", value_props: ["Agency-level at 10x speed"] }, buyer: { who: "Founders" }, voice: { words_to_avoid: ["synergy"] } };
    const withFacts = renderClientBlock({ brand, facts: { count: 2, how_it_works: ["It is a chat."], customer_words: ["Why is my cost per sale going up?"] }, page: { site_copy: "HERO LINE" } });
    expect(withFacts).toContain("What it is and what the buyer gets:\n  - It is a chat.");
    expect(withFacts).toContain('"Why is my cost per sale going up?"');
    expect(withFacts).not.toContain("HERO LINE");
    expect(withFacts).not.toContain("10x speed");
    const noFacts = renderClientBlock({ brand, facts: { count: 0 }, page: { site_copy: "HERO LINE" } });
    expect(noFacts).toContain("HERO LINE");
    expect(noFacts).toContain("10x speed");
  });
});

describe("typed angles and the menu message", () => {
  it("writes typed angles' ads whole, with the v2 guidance", () => {
    expect(typedIdeasInputSchema.safeParse({ heard: null, change_summary: null, ads: [idea({ argument: "Their own" })] }).success).toBe(true);
    const anglePick = { current: 1, versions: [{ n: 1, options: [{ label: "Their own", argument: "a" }] }], chosen: [{ label: "Their own", argument: "a", from_owner: true }], chosen_at: "t" };
    const brief = renderAdWriterBrief("typed", { anglePick });
    expect(brief).toContain("Each ad is a different bet");
    expect(brief).toContain("its angle's label, word for word");
    expect(renderPhaseBrief(PHASES.CONCEPTS, { anglePick, creativeV2: true })).not.toContain("Each ad is a different bet");
  });

  it("says the buyer back above the picker, without machine dashes", () => {
    const concepts = menuConcepts([{ label: "Straight answers", concepts: [concept()] }]);
    const anglePick = { current: 1, versions: [{ n: 1, at: "2026-09-30T00:00:00Z", buyer_read: "Busy founder \u2014 no time; wants answers.", options: [{ label: "Straight answers" }] }] };
    const doc = renderAngleOptionsDocument({ anglePick, concepts: { current: 1, versions: [{ n: 1, at: "2026-09-30T00:00:01Z", concepts }] } });
    expect(doc).toContain("Who I wrote these for:\n\n> Busy founder, no time, wants answers.");
  });
});

describe("a v2 box settles", () => {
  it("is complete with its agreed copy and the objective's CTA, so generation stops", async () => {
    const { deriveStatus } = await import("@/lib/ads/cohortDraft/cohortDraftShape");
    const { copyForBox } = await import("@/lib/ai/agents/blot/creativePhase/generation/buildCreativeContext");
    const { objectiveCta } = await import("@/lib/ads/creative/objectiveCta");
    const box = { angle: { label: "Straight answers", design }, agreed_copy: { primary_text: "Ask Blot.", headline: "Plain answers", description: "Free for 7 days" } };
    const generated = { cta: objectiveCta("SALES") };
    const bound = { ...box, asset_id: "a1", cta: generated.cta, copy: copyForBox(generated, box) };
    expect(bound.copy.primary_texts[0].text).toBe("Ask Blot.");
    expect(deriveStatus(bound)).toBe("complete");
    expect(deriveStatus({ ...bound, cta: null })).not.toBe("complete");
  });
});

describe("the argument names the ad, so it is copy (live test 2026-10-05)", () => {
  it("sends back a dash in the argument, and leaves a plain one alone", () => {
    const check = (argument) => checkV2Concepts(menuConcepts(ideasToOptions([idea({ argument })])), { sections: {} }).join(" ");
    expect(check("Blot never touches your budget — it recommends")).toMatch(/argument uses an em dash/);
    expect(check("Blot never touches your budget")).not.toMatch(/em dash/);
  });
});
