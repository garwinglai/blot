/**
 * The records a campaign turn saved have to survive the trip to the turn that uses them.
 *
 * ⚠️ THE BUG THIS REPLACES A GREP FOR. A campaign record was added and three of its six
 * hand-written call sites in runBlot were missed. Nothing threw and every unit test passed,
 * because a dropped record arrives as `undefined` and every consumer reads that as "nothing
 * saved yet" — which is exactly what a fresh conversation looks like. The visible symptom
 * would have been Blot rewriting the whole ad set on every turn, forever.
 *
 * So there is one key list, one reader, one merge, and these tests hold the producer, the
 * merge and every consumer against it. Adding a record without adding it to the list, or
 * naming it differently on either side, fails here.
 */
import { describe, it, expect, vi } from "vitest";
import { CAMPAIGN_RECORD_KEYS, readCampaignRecords, mergeCampaignRecords, noCampaignRecordsYet } from "../campaignRecords";
import { advanceCampaignFlow } from "../advanceCampaignFlow";
import { resolveCampaignPhase, phaseSettings, hasCampaignIntent, PHASES } from "../phase";
import { renderCampaignTail } from "../prompt/renderCampaignTail";

const concept = { id: "1a", angle: "Money out, no read back", hook: "Your ads shouldn't need you", idea: "i", angle_index: 0 };
const chosenConcepts = {
  version: 1, product_id: "p1", current: 1, versions: [{ n: 1, concepts: [concept] }],
  chosen_at: "t", chosen_version: 1, chosen: [concept], chosen_by: "owner",
};
const answeredImages = { version: 1, product_id: "p1", asked_at: "t", concept_ids: ["1a"], choices: [{ concept_id: "1a", source: "generate" }] };
const research = { product_id: "p1", gathered_at: "t", intake: {}, sections: { product: { title: "Blot" } }, gaps: [] };

describe("one list, one reader, one merge", () => {
  it("the reader produces exactly the keys on the list", () => {
    const keys = Object.keys(readCampaignRecords({ metadata: {} }, { productId: "p1" }));
    expect(keys.sort()).toEqual([...CAMPAIGN_RECORD_KEYS].sort());
  });

  it("the merge keeps a record the step did not touch and takes one it did", () => {
    const saved = { productCheck: { a: 1 }, research, offer: null, concepts: null, strategy: null };
    const merged = mergeCampaignRecords(saved, { research: null, concepts: chosenConcepts });
    expect(merged.productCheck).toEqual({ a: 1 });
    // null means "not moved", so the saved one stands. Only a real record replaces it.
    expect(merged.research).toBe(research);
    expect(merged.concepts).toBe(chosenConcepts);
    expect(Object.keys(merged).sort()).toEqual([...CAMPAIGN_RECORD_KEYS].sort());
  });
});

describe("the flow step hands back every record, on every path", () => {
  const io = { supabase: {}, userId: "u1", conversationId: "c1", conversation: { metadata: {} } };

  it("with no product picked", async () => {
    const out = await advanceCampaignFlow({ ...io, productId: null, transcript: [], extract: async () => ({}) });
    for (const key of CAMPAIGN_RECORD_KEYS) expect(out, key).toHaveProperty(key);
  });

  it("with a product in scope", async () => {
    const out = await advanceCampaignFlow({
      ...io, productId: "p1", transcript: [], extract: async () => ({}),
      gather: vi.fn(), loadProduct: async () => null,
    });
    for (const key of CAMPAIGN_RECORD_KEYS) expect(out, key).toHaveProperty(key);
  });
});

/**
 * ⚠️ EVERY CONSUMER IS FED THROUGH THE SPREAD, so a rename on either side fails here.
 * This is the half a grep of runBlot could never check: that the names the reader produces
 * are the names each consumer actually destructures.
 */
describe("every consumer reads the records by the names the reader produces", () => {
  // Settled, because these assertions are about the steps AFTER the offer. An unanswered
  // one correctly holds every one of them, which is the offer step's own test.
  const settledOffer = { version: 1, product_id: "p1", at: "2026-09-22T00:00:00Z", offer: null };
  const settledAnglePick = {
    version: 1, product_id: "p1", current: 1,
    versions: [{ n: 1, options: [{ label: "Money out, no read back" }] }],
    chosen_at: "2026-09-23T00:00:00Z", chosen_version: 1, chosen: [{ label: "Money out, no read back" }],
  };
  const generateAll = { version: 1, product_id: "p1", asked_at: "t", answer: "generate", asset_ids: [], reconcile: null };
  const records = { productCheck: null, research, offer: settledOffer, ownAds: generateAll, anglePick: settledAnglePick, concepts: chosenConcepts, images: answeredImages, strategy: null };
  const base = { campaignIntent: true, activeProductId: "p1" };

  it("hasCampaignIntent sees the research and the concepts", () => {
    expect(hasCampaignIntent({ ...records })).toBe(true);
    expect(hasCampaignIntent({ ...records, research: null })).toBe(true);
    expect(hasCampaignIntent({ productCheck: null, research: null, concepts: null, strategy: null })).toBe(false);
  });

  // The whole point of this file: a record the reader produces and a consumer never
  // destructures fails silently, because an absent record reads as "nothing saved yet".
  it("resolveCampaignPhase sees every choice, so each unsettled one holds its step", () => {
    expect(resolveCampaignPhase({ ...base, ...records })).toBe(PHASES.BUILD);
    expect(resolveCampaignPhase({ ...base, ...records, images: null })).toBe(PHASES.IMAGES);
    expect(resolveCampaignPhase({ ...base, ...records, concepts: null, images: null })).toBe(PHASES.ANGLE_PICK);
    expect(resolveCampaignPhase({ ...base, ...records, anglePick: null, concepts: null, images: null })).toBe(PHASES.ANGLE_PICK);
    expect(resolveCampaignPhase({ ...base, ...records, ownAds: null, anglePick: null, concepts: null, images: null })).toBe(PHASES.OWN_ADS);
  });

  it("phaseSettings sees the concepts, so the picture question is assembled only once", () => {
    expect(phaseSettings(PHASES.IMAGES, { ...records, images: null }).assembles).toBe(true);
    expect(phaseSettings(PHASES.IMAGES, records).assembles).toBe(false);
  });

  // ⚠️ Asserted on the block's CONTENT, not the string "[CONCEPTS]": the build brief names
  // the block, so a tail with no block at all still mentions it.
  it("renderCampaignTail sees the concepts, so the ads reach the build", () => {
    expect(renderCampaignTail({ phase: PHASES.BUILD, ...records })).toContain("Your ads shouldn't need you");
    expect(renderCampaignTail({ phase: PHASES.BUILD, ...records, concepts: null })).not.toContain("Your ads shouldn't need you");
  });

  /**
   * ⚠️ IT ANSWERS "IS THIS THE FIRST THING BLOT WILL SAY ABOUT THIS CAMPAIGN", AND IT HAS
   * TO BE READ BEFORE THE TURN'S WORK RUNS. The turn an owner asks for a campaign is the
   * turn the product check and the research are both saved, so read afterwards it is false
   * on the one turn it exists to identify.
   */
  describe("noCampaignRecordsYet", () => {
    it("is true only while nothing at all is saved", () => {
      expect(noCampaignRecordsYet(readCampaignRecords({ metadata: {} }, { productId: "p1" }))).toBe(true);
      expect(noCampaignRecordsYet({})).toBe(true);
      expect(noCampaignRecordsYet(records)).toBe(false);
    });

    // Every key counts, so a new record cannot quietly stop closing it.
    it("is closed by any one record on the list", () => {
      for (const key of CAMPAIGN_RECORD_KEYS) {
        expect(noCampaignRecordsYet({ [key]: { at: "t" } })).toBe(false);
      }
    });
  });
});
