import { describe, it, expect } from "vitest";
import { buildAdStrategyStamp, deriveAngleKey } from "../adStrategyStamp";
import { groupCreativesForPush } from "@/lib/ads/cohortDraft/pushRows";
import { toBoxAngle } from "@/lib/ai/agents/blot/creativePhase/generation/seedCohort";

describe("deriveAngleKey", () => {
  it("uses the motivation, not the prose", () => {
    /**
     * ⚠️ THE BUG THIS EXISTS FOR. The model retypes its angles on every tool call, so it
     * paraphrases constantly. Slugging the label made one bet into two permanent keys,
     * and a product that tested one angle six times looked like six angles tested once.
     */
    const a = { label: "Meta ads that run themselves", angle_strategy: "time_saving" };
    const b = { label: "Still managing Meta ads manually?", angle_strategy: "time_saving" };
    expect(deriveAngleKey(a).key).toBe("time_saving");
    expect(deriveAngleKey(b).key).toBe("time_saving");
    expect(deriveAngleKey(a).key).toBe(deriveAngleKey(b).key);
  });

  it("marks a prose fallback as unstable rather than passing it off as a key", () => {
    // ⚠️ A fallback that looks like the real thing lets a reader mix a stable key with a
    // paraphrase-sensitive one and report confident nonsense.
    const out = deriveAngleKey({ label: "Cheaper than an agency!" });
    expect(out.key).toBe("cheaper_than_an_agency");
    expect(out.key_source).toBe("label_slug_unstable");
  });

  it("returns nothing rather than an empty key", () => {
    expect(deriveAngleKey({}).key).toBeNull();
    expect(deriveAngleKey(null).key).toBeNull();
  });
});

describe("buildAdStrategyStamp", () => {
  const angle = {
    label: "Agency quality at $59",
    angle_strategy: "cost_value",
    awareness: "solution_aware",
    buyer_reason: "an agency costs 40% of what they spend",
  };

  it("records the bet, keyed stably and labelled for humans", () => {
    const s = buildAdStrategyStamp({ angle, creative: { ad_index: 2 } });
    expect(s.angle_key).toBe("cost_value");
    expect(s.angle_key_source).toBe("angle_strategy");
    expect(s.angle_label).toBe("Agency quality at $59");
    expect(s.awareness).toBe("solution_aware");
    expect(s.buyer_reason).toBe("an agency costs 40% of what they spend");
  });

  it("keeps ad_index, which is the join back to the approved shot", () => {
    // ⚠️ The bridge dropped it. The scene the owner approved is keyed on ad_index, so
    // without it a live ad cannot be traced to the picture that was agreed for it.
    expect(buildAdStrategyStamp({ angle, creative: { ad_index: 0 } }).ad_index).toBe(0);
    expect(buildAdStrategyStamp({ angle, creative: {} }).ad_index).toBeNull();
  });

  it("a campaign-wide offer is carried by every ad", () => {
    const offer = { type: "discount_percent", applies_to_ad_index: null };
    expect(buildAdStrategyStamp({ angle, creative: { ad_index: 1 }, offer }).carries_offer).toBe(true);
    expect(buildAdStrategyStamp({ angle, creative: { ad_index: 1 }, offer }).offer_type).toBe("discount_percent");
  });

  it("a pinned offer is carried by exactly one ad", () => {
    // Analysis has to know whether an ad's result was bought with a discount, and a
    // campaign-level flag cannot answer that for a pinned deal.
    const offer = { type: "bundle", applies_to_ad_index: 2 };
    expect(buildAdStrategyStamp({ angle, creative: { ad_index: 2 }, offer }).carries_offer).toBe(true);
    expect(buildAdStrategyStamp({ angle, creative: { ad_index: 0 }, offer }).carries_offer).toBe(false);
    expect(buildAdStrategyStamp({ angle, creative: { ad_index: 0 }, offer }).offer_type).toBeNull();
  });

  it("full price means no ad carries an offer", () => {
    expect(buildAdStrategyStamp({ angle, creative: { ad_index: 0 }, offer: null }).carries_offer).toBe(false);
  });

  it("stamps nothing speculative", () => {
    // ⚠️ Every key here must have a live writer. A slot reserved for future data is how
    // this repo ended up with four dead tables and an awareness field read everywhere and
    // written nowhere for months.
    const keys = Object.keys(buildAdStrategyStamp({ angle, creative: { ad_index: 0 } }));
    expect(keys.sort()).toEqual([
      "ad_index", "angle_key", "angle_key_source", "angle_label",
      "awareness", "buyer_reason", "carries_offer", "creative_tags", "offer_type",
    ]);
  });
});

it("stamps the concept's tags, cleaned to the lists, and null without them", () => {
  const angle = { label: "Save time", angle_strategy: "time_saving" };
  const tagged = { ...angle, tags: { speaks_to: "owners", picture: "contrast", hook_type: "question", offer: "free_trial", junk: 1 } };
  expect(buildAdStrategyStamp({ angle: tagged }).creative_tags).toEqual({ speaks_to: "owners", picture: "contrast", hook_type: "question", offer: "free_trial" });
  expect(buildAdStrategyStamp({ angle: { ...angle, tags: { picture: "not_a_picture" } } }).creative_tags).toBeNull();
  expect(buildAdStrategyStamp({ angle }).creative_tags).toBeNull();
});

describe("the stamp survives the real bridge", () => {
  /**
   * ⚠️ THE WRITER'S REAL OUTPUT, NOT A FIXTURE. The record died before precisely because
   * the experiment metadata was computed and then hand-omitted from the insert. This
   * drives the genuine angle shape through the genuine bridge.
   */
  const creative = (adIndex, angle) => ({
    ad_index: adIndex,
    asset_id: `asset-${adIndex}`,
    angle: toBoxAngle(angle),
    copy: { headlines: [{ text: "A headline" }], primary_texts: [{ text: "Body" }] },
    cta: "Learn more",
    media_type: "image",
    status: "complete",
  });

  it("carries angle key, awareness and ad_index onto every ad", () => {
    const angle = {
      label: "Still doing this by hand?",
      angle_strategy: "time_saving",
      awareness: "problem_aware",
      buyer_reason: "they lose an evening a week to it",
    };
    const { adsPerExperimentIndex } = groupCreativesForPush(
      [creative(0, angle), creative(1, angle)],
      { offer: { type: "discount_percent", applies_to_ad_index: null } },
    );
    const ads = adsPerExperimentIndex.flat();
    expect(ads).toHaveLength(2);
    for (const ad of ads) {
      expect(ad.strategy_stamp.angle_key).toBe("time_saving");
      expect(ad.strategy_stamp.awareness).toBe("problem_aware");
      expect(ad.strategy_stamp.carries_offer).toBe(true);
    }
    expect(ads.map((a) => a.strategy_stamp.ad_index).sort()).toEqual([0, 1]);
  });

  it("two angles come through as two different keys", () => {
    const { adsPerExperimentIndex } = groupCreativesForPush([
      creative(0, { label: "Time back", angle_strategy: "time_saving", awareness: "problem_aware" }),
      creative(1, { label: "What you believe is wrong", angle_strategy: "objection", awareness: "solution_aware" }),
    ], null);
    const keys = adsPerExperimentIndex.flat().map((a) => a.strategy_stamp.angle_key);
    expect(new Set(keys).size).toBe(2);
    expect(keys).toContain("objection");
  });

  it("awareness reaches the stamp through toBoxAngle's single name", () => {
    // The retired `awareness_level` key still has a write-side fallback; the stamp must
    // read whatever toBoxAngle actually produced.
    const { adsPerExperimentIndex } = groupCreativesForPush(
      [creative(0, { label: "X", angle_strategy: "pain", awareness_level: "most_aware" })], null,
    );
    expect(adsPerExperimentIndex.flat()[0].strategy_stamp.awareness).toBe("most_aware");
  });
});
