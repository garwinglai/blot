/**
 * The records a campaign turn saved have to survive the trip to the turn that uses them.
 *
 * ⚠️ THE BUG THIS REPLACES A GREP FOR. The angles record was added and three of its six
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
import { CAMPAIGN_RECORD_KEYS, readCampaignRecords, mergeCampaignRecords } from "../campaignRecords";
import { advanceCampaignFlow } from "../advanceCampaignFlow";
import { resolveCampaignPhase, phaseSettings, hasCampaignIntent, PHASES } from "../phase";
import { renderCampaignTail } from "../prompt/renderCampaignTail";

const ads = [{
  angle: "Hands off", angle_strategy: "time_effort", buyer_reason: "no time", awareness: "solution_aware",
  hook: "Your ads shouldn't need you", primary_text: "Blot runs them.", headline: "Ads that run themselves",
  creative_source: "generate", asset_id: null, from_owner: false, picture_direction: "",
}];
const agreedAngles = {
  version: 1, product_id: "p1", current: 1,
  versions: [{ n: 1, at: "2026-09-20T00:00:00Z", ads }], agreed_at: "t", agreed_version: 1,
};
const research = { product_id: "p1", gathered_at: "t", intake: {}, sections: { product: { title: "Blot" } }, gaps: [] };

describe("one list, one reader, one merge", () => {
  it("the reader produces exactly the keys on the list", () => {
    const keys = Object.keys(readCampaignRecords({ metadata: {} }, { productId: "p1" }));
    expect(keys.sort()).toEqual([...CAMPAIGN_RECORD_KEYS].sort());
  });

  it("the merge keeps a record the step did not touch and takes one it did", () => {
    const saved = { productCheck: { a: 1 }, research, angles: null, strategy: null };
    const merged = mergeCampaignRecords(saved, { research: null, angles: agreedAngles });
    expect(merged.productCheck).toEqual({ a: 1 });
    // null means "not moved", so the saved one stands. Only a real record replaces it.
    expect(merged.research).toBe(research);
    expect(merged.angles).toBe(agreedAngles);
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
  const records = { productCheck: null, research, angles: agreedAngles, strategy: null };

  it("hasCampaignIntent sees the research and the angles", () => {
    expect(hasCampaignIntent({ ...records })).toBe(true);
    expect(hasCampaignIntent({ ...records, research: null })).toBe(true);
    expect(hasCampaignIntent({ productCheck: null, research: null, angles: null, strategy: null })).toBe(false);
  });

  it("resolveCampaignPhase sees the angles, so an agreed set moves it to the build", () => {
    const base = { campaignIntent: true, activeProductId: "p1" };
    expect(resolveCampaignPhase({ ...base, ...records })).toBe(PHASES.BUILD);
    expect(resolveCampaignPhase({ ...base, ...records, angles: null })).toBe(PHASES.ANGLES);
  });

  it("phaseSettings sees the angles, so a written set drops the wait it promised", () => {
    expect(phaseSettings(PHASES.ANGLES, records).restingStatus).not.toContain("minute");
    expect(phaseSettings(PHASES.ANGLES, { ...records, angles: null }).restingStatus).toContain("minute");
  });

  // ⚠️ Asserted on the block's CONTENT, not the string "[ADS]": the build brief names the
  // block, so a tail with no block at all still mentions it. The hook only exists if the
  // record was actually rendered, which is the thing being checked.
  it("renderCampaignTail sees the angles, so the ads reach the prompt", () => {
    const withAds = renderCampaignTail({ phase: PHASES.BUILD, ...records });
    expect(withAds).toContain("Your ads shouldn't need you");
    expect(renderCampaignTail({ phase: PHASES.BUILD, ...records, angles: null })).not.toContain("Your ads shouldn't need you");
  });
});
