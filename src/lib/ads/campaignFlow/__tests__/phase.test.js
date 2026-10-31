import { describe, it, expect } from "vitest";
import { buildSimpleTools } from "@/lib/ai/agents/blot/simple/buildSimpleTools";
import { hasCampaignIntent } from "../phase";
import { EFFORT_TIERS } from "@/lib/ai/shared/chatThinking";
import { BUILD_ESTIMATE_PHRASE } from "../buildEstimate";

const research = (over = {}) => ({ product_id: "p1", gaps: [], continued_without_at: null, ...over });
const ads = [{ creative_source: "owner_asset", asset_id: "a1" }, { creative_source: "generate" }];
const strategy = (over = {}) => ({ version: 2, product_id: "p1", current: 1, versions: [{ n: 1, strategy: { ads } }], ...over });
/**
 * ⚠️ A SETTLED OFFER, BECAUSE THE OFFER STEP SITS BETWEEN THE BUDGET AND THE GAPS. These
 * fixtures are about the steps AFTER it, and an unanswered offer correctly holds every one
 * of them — which is the offer step's own test, not this file's.
 */
const settledOffer = { version: 1, product_id: "p1", at: "2026-09-22T00:00:00Z", offer: null };
/**
 * ⚠️ SETTLED CHOICES, BECAUSE THE ANGLES, CONCEPTS AND PICTURES SIT BETWEEN THE GAPS AND THE
 * BUILD. Fixtures about other steps carry all three settled; each choice's own test below
 * opens one up.
 */
const settledAnglePick = {
  version: 1, product_id: "p1", current: 1,
  versions: [{ n: 1, options: [{ label: "Money out, no read back" }, { label: "Agency bill" }] }],
  chosen_at: "2026-09-23T00:00:00Z", chosen_version: 1, chosen: [{ label: "Money out, no read back" }],
};
const concept = (id, angleIndex = 0) => ({ id, angle: "Money out, no read back", hook: `hook ${id}`, idea: "i", angle_index: angleIndex });
const settledConcepts = {
  version: 1, product_id: "p1", current: 1, versions: [{ n: 1, concepts: [concept("1a"), concept("1b")] }],
  chosen_at: "t", chosen_version: 1, chosen: [concept("1a")], chosen_by: "owner",
};
const settledImages = { version: 1, product_id: "p1", asked_at: "t", concept_ids: ["1a"], choices: [{ concept_id: "1a", source: "generate" }] };
/** The owner answered the images question with "Have Blot generate", so the picker runs. */
const generateAll = { version: 1, product_id: "p1", asked_at: "t", answer: "generate", asset_ids: [], reconcile: null };
const base = { campaignIntent: true, activeProductId: "p1", offer: settledOffer, ownAds: generateAll, anglePick: settledAnglePick, concepts: settledConcepts, images: settledImages };


describe("hasCampaignIntent", () => {
  it("reads artifacts only", () => {
    expect(hasCampaignIntent({ conversation: { metadata: { active_product_id: "p1" } } })).toBe(false);
    expect(hasCampaignIntent({ conversation: { metadata: { build_method: { choice: "blot" } } } })).toBe(true);
    expect(hasCampaignIntent({ research: research() })).toBe(true);
  });
});



