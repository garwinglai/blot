import { describe, it, expect } from "vitest";
import { creativePlan, budgetAdCount } from "../creativePlan";
import { ownAdConcepts } from "../ownAdConcepts";
import { vi } from "vitest";
import { dropsByName, verifyCountReply, readCountReply } from "../readCountReply";
import { saidNoOwnAds } from "../ownAdsRecord";
import { renderAdCountDocument } from "../../prompt/renderAdCountDocument";
import { adsFromConcepts } from "../../strategy/adsFromConcepts";

// $20 a day on the rough $10-a-day floor per ad reads two ads.
const research = (shared = []) => ({ intake: { daily_budget_cents: 2000, currency: "USD" }, sections: { creatives: { shared } } });
const ad = (id, over = {}) => ({ key: id, asset_id: id, name: `${id}.png`, url: `https://x/${id}.png`, kind: "finished_ad", shows: `shows ${id}`, argues: `argues ${id}`, angle_strategy: "pain", tags: { picture: "contrast", hook_type: "question", offer: "none", speaks_to: null }, words: `words ${id}`, dated_claims: null, ...over });
const own = (ids, reconcile = null) => ({ version: 1, product_id: "p1", asked_at: "t", answer: "shared", asset_ids: ids, reconcile });

describe("creativePlan", () => {
  it("is nothing until they answer, and the picker's whole count when Blot makes them all", () => {
    expect(creativePlan({ ownAds: null, research: research() })).toBeNull();
    expect(creativePlan({ ownAds: { ...own([]), answer: "generate" }, research: research() })).toMatchObject({ own: 0, target: 2, slots: 2, open: false, needsPicker: true });
  });

  it("matches, falls short or runs over the budget's count", () => {
    expect(creativePlan({ ownAds: own(["a", "b"]), research: research() })).toMatchObject({ gap: null, open: false, needsPicker: false });
    expect(creativePlan({ ownAds: own(["a"]), research: research() })).toMatchObject({ gap: "under", open: true });
    expect(creativePlan({ ownAds: own(["a"], { own_count: 1, decision: "fill" }), research: research() })).toMatchObject({ slots: 1, needsPicker: true });
    expect(creativePlan({ ownAds: own(["a", "b", "c"]), research: research() })).toMatchObject({ gap: "over", open: true });
    expect(creativePlan({ ownAds: own(["a", "b", "c"], { own_count: 3, decision: "dropped", dropped: ["c"] }), research: research() })).toMatchObject({ own: 2, open: false, needsPicker: false });
  });

  it("reads two ads when nothing has priced the budget", () => {
    expect(budgetAdCount(null)).toBe(2);
  });
});

describe("what the owner says at these steps", () => {
  it("hears a plain no in their own words", () => {
    expect(saidNoOwnAds("No, I don't have any")).toBe(true);
    expect(saidNoOwnAds("nope, you make them")).toBe(true);
    expect(saidNoOwnAds("which images work best?")).toBe(false);
  });

  // A typed answer to the count goes to a model; only what that question allows is kept.
  it("keeps a fill only when short, a drop only when over, and only ads that exist", () => {
    const ads = [ad("spring"), ad("summer"), ad("fall")];
    expect(verifyCountReply({ decision: "fill" }, { gap: "under", ads })).toEqual({ decision: "fill" });
    expect(verifyCountReply({ decision: "fill" }, { gap: "over", ads })).toBeNull();
    expect(verifyCountReply({ decision: "keep" }, { gap: "over", ads })).toEqual({ decision: "keep" });
    expect(verifyCountReply({ decision: "drop", names: ["fall.png"] }, { gap: "over", ads })).toEqual({ decision: "dropped", dropped: ["fall"] });
    expect(verifyCountReply({ decision: "drop", names: ["winter"] }, { gap: "over", ads })).toBeNull();
    expect(verifyCountReply({ decision: "none" }, { gap: "under", ads })).toBeNull();
  });

  it("matches a named drop in code, and asks the model only when nothing is named", async () => {
    const ads = [ad("spring"), ad("summer"), ad("fall")];
    const generate = vi.fn(async () => ({ object: { decision: "fill", names: [] } }));
    expect(await readCountReply({ text: "drop #fall", gap: "over", ads, target: 2, generate })).toEqual({ decision: "dropped", dropped: ["fall"] });
    expect(generate).not.toHaveBeenCalled();
    expect(await readCountReply({ text: "use this one then generate the rest", gap: "under", ads: [ads[0]], target: 2, generate })).toEqual({ decision: "fill" });
  });

  it("finds the ad they name to drop, with or without # or the extension", () => {
    const ads = [ad("spring"), ad("summer"), ad("fall")];
    expect(dropsByName("drop #fall", ads)).toEqual(["fall"]);
    expect(dropsByName("lose the summer one", ads)).toEqual(["summer"]);
    expect(dropsByName("hmm not sure", ads)).toBeNull();
  });
});

describe("the owner's ads in the build", () => {
  it("become concepts that run as they are, with what the read saw", () => {
    const [c] = ownAdConcepts(own(["a"]), research([ad("a", { dated_claims: "Ends Friday" })]));
    expect(c).toMatchObject({ id: "y1", angle: "argues a", hook: "words a", source: "own_ad", asset_id: "a", dated_claims: "Ends Friday", angle_index: -1 });
  });

  it("run as owner assets, ahead of Blot's, with their tags", () => {
    const concepts = [...ownAdConcepts(own(["a"]), research([ad("a")])), { id: "1a", angle: "One", hook: "h", idea: "i", angle_index: 0, tags: { picture: "before_after" } }];
    const written = [{ concept_id: "y1", primary_text: "p", headline: "h", description: "d" }, { concept_id: "1a", primary_text: "p", headline: "h", description: "d" }];
    const { ads } = adsFromConcepts({ concepts, angles: [{ label: "One", angle_strategy: "cost_value" }], written });
    expect(ads.map((a) => a.concept_id)).toEqual(["y1", "1a"]);
    expect(ads[0]).toMatchObject({ creative_source: "owner_asset", asset_id: "a", angle_strategy: "pain", tags: { picture: "contrast" } });
    expect(ads[1]).toMatchObject({ creative_source: "generate", angle_strategy: "cost_value", tags: { picture: "before_after" } });
  });

  it("asks Blot to write up the owner's own idea, and uses what it wrote", () => {
    const concepts = [{ id: "o1", angle: null, hook: null, idea: "founder on camera", angle_index: 99, from_owner: true, needs_writing: true }];
    const written = [{ concept_id: "o1", primary_text: "p", headline: "h", description: "d" }];
    expect(adsFromConcepts({ concepts, written }).fix[0]).toMatch(/owner_ideas/);
    const ideas = [{ concept_id: "o1", angle: "Built by a founder", angle_strategy: "social_proof", awareness: "problem_aware", hook: "I built this.", tags: { picture: "payoff_in_use" } }];
    const { ads } = adsFromConcepts({ concepts, written, ownerIdeas: ideas });
    expect(ads[0]).toMatchObject({ angle: "Built by a founder", hook: "I built this.", from_owner: true, tags: { picture: "payoff_in_use" } });
  });
});

describe("the count check message", () => {
  it("says back what they provided and offers to fill the rest when it is fewer", () => {
    const doc = renderAdCountDocument({ ownAds: own(["a"]), research: research([ad("a")]) });
    expect(doc).toContain("Here's what you shared, and how I'll use each one:");
    expect(doc).toContain('"hook":"#a.png","use":"Run as it is"');
    expect(doc).toContain("can test **2 ads**");
    expect(doc).toContain("[Keep current]");
    expect(doc).toContain("[Have Blot generate the rest]");
  });

  it("offers to drop one when they provided more, naming each", () => {
    const doc = renderAdCountDocument({ ownAds: own(["a", "b", "c"]), research: research([ad("a"), ad("b"), ad("c")]) });
    expect(doc).toContain('"hook":"#c.png"');
    expect(doc).toContain("reads about **2 ads** cleanly");
    expect(doc).toContain("[Keep as is]");
    expect(doc).not.toMatch(/[—;]/);
  });

  // ⚠️ Owner call 2026-09-29: what they gave earlier is said back, never asked for again.
  it("says it came from earlier in the chat, with references and descriptions counted as ads", () => {
    const items = [
      { key: "a", source: "own_ad", asset_id: "a" },
      { key: "ref-0", source: "reference", asset_id: null, reference_index: 0, use: "remake_for_product" },
      { key: "desc-1", source: "describe", description: "a dog in a bath" },
    ];
    const ownAds = { version: 1, product_id: "p1", asked_at: "t", from_earlier: true, answer: "shared", items, reconcile: null };
    const r = { ...research([ad("a")]), sections: { creatives: { shared: [ad("a")], references: [{ reference_index: 0, url: "https://r/0.png" }] } } };
    const doc = renderAdCountDocument({ ownAds, research: r });
    expect(doc).toContain("From what you've shared so far, I have 3 ads ready");
    expect(doc).toContain('"use":"Copy its layout for your product"');
    expect(doc).toContain('"thumb":"https://r/0.png"');
    expect(doc).toContain('"hook":"a dog in a bath","use":"Made to your description"');
  });

  it("says nothing when the count already matches", () => {
    expect(renderAdCountDocument({ ownAds: own(["a", "b"]), research: research() })).toBe("");
  });
});

describe("what the build and the owner are shown", () => {
  it("tells the build to write copy that fits their ad, and to flag what can go stale", async () => {
    const { renderConceptsBlock } = await import("../../prompt/renderConceptsBlock");
    const block = renderConceptsBlock({ ownAds: own(["a"]), research: research([ad("a", { dated_claims: "Ends Friday" })]) });
    expect(block).toContain("Ad 1 = y1 (the owner's own)");
    expect(block).toContain("Write the copy to fit what it shows and says");
    expect(block).toContain('words on it: "words a"');
    expect(block).toContain('can go stale: "Ends Friday"');
  });

  it("lists every ad with its picture for the owner to confirm, then the tab", async () => {
    const { renderMatchupBlock } = await import("../../prompt/renderMatchupBlock");
    const concepts = { chosen_at: "t", chosen_version: 1, current: 1, chosen: [{ id: "1a", hook: "One" }, { id: "2a", hook: "Two" }] };
    const images = { choices: [{ concept_id: "1a", source: "own_ad", asset_id: "a" }, { concept_id: "2a", source: "generate" }] };
    const doc = renderMatchupBlock({ concepts, images, research: research([ad("a")]) });
    expect(doc).toContain('"use":"Your image, used as it is","note":null,"thumb":"https://x/a.png"');
    expect(doc).toContain('"use":"Blot makes it"');
    expect(doc).toContain("[Confirm and build]");
  });
});

describe("reading what they already provided", async () => {
  const { verifyProvided } = await import("../readProvided");
  const shared = [{ asset_id: "a", kind: "finished_ad" }, { asset_id: "v", kind: "video_ad" }];
  const transcript = [{ role: "user", content: "run my ad, and make one showing a dog in a bath" }];

  it("keeps what they really shared and really said, one item per picture", () => {
    const items = verifyProvided({ items: [
      { source: "own_ad", asset_id: "a" },
      { source: "own_ad", asset_id: "a" },
      { source: "own_ad", asset_id: "made-up" },
      { source: "reference", asset_id: "v", use: "remake_for_product" },
      { source: "reference", reference_index: 3 },
      { source: "describe", description: "a dog in a bath" },
      { source: "describe", description: "a cat on a roof" },
    ] }, { shared, references: [], transcript });
    expect(items).toEqual([
      { key: "a", source: "own_ad", asset_id: "a" },
      // A video can only run as it is.
      { key: "v", source: "own_ad", asset_id: "v" },
      { key: "desc-1", source: "describe", description: "a dog in a bath" },
    ]);
  });

  it("turns their references and descriptions into ads the build writes up", () => {
    const ownAds = { version: 1, answer: "shared", items: [{ key: "ref-0", source: "reference", reference_index: 0, use: "inspiration" }, { key: "desc-1", source: "describe", description: "a dog in a bath" }] };
    const concepts = ownAdConcepts(ownAds, { sections: { creatives: { shared: [], references: [{ url: "https://r/0.png" }] } } });
    expect(concepts[0]).toMatchObject({ id: "y1", needs_writing: true, source: "reference", reference_index: 0, name: "Research ad 1" });
    expect(concepts[1]).toMatchObject({ id: "y2", needs_writing: true, source: "describe", idea: "a dog in a bath" });
    const written = concepts.map((c) => ({ concept_id: c.id, primary_text: "p", headline: "h", description: "d" }));
    const ownerIdeas = concepts.map((c) => ({ concept_id: c.id, angle: "A", angle_strategy: "pain", awareness: "problem_aware", hook: "H", tags: { picture: "contrast" } }));
    const { ads } = adsFromConcepts({ concepts, written, ownerIdeas });
    expect(ads[0]).toMatchObject({ creative_source: "owner_reference", reference_index: 0, reference_use: "inspiration" });
    expect(ads[1]).toMatchObject({ creative_source: "generate", picture_direction: "a dog in a bath" });
  });
});
