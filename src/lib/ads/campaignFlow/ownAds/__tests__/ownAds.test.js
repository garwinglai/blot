import { describe, it, expect } from "vitest";
import { creativePlan, budgetAdCount } from "../creativePlan";
import { ownAdConcepts } from "../ownAdConcepts";
import { vi } from "vitest";
import { saidNoOwnAds } from "../ownAdsRecord";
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


describe("what the build and the owner are shown", () => {
  it("tells the build to write copy that fits their ad, and to flag what can go stale", async () => {
    const { renderConceptsBlock } = await import("../../prompt/renderConceptsBlock");
    const block = renderConceptsBlock({ ownAds: own(["a"]), research: research([ad("a", { dated_claims: "Ends Friday" })]) });
    expect(block).toContain("Ad 1 = y1 (the owner's own)");
    expect(block).toContain("Write the copy to fit what it shows and says");
    expect(block).toContain('words on it: "words a"');
    expect(block).toContain('can go stale: "Ends Friday"');
  });

});

