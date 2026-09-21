/**
 * The ads step — the one thing still put to the owner for approval.
 *
 * Two properties carry the weight. The set has to be a real test (no two ads arguing the
 * same motivation, no ad claiming an image nobody shared), and a picture direction has to
 * be the OWNER's. The second is the scar: a shot described in chat and then generated
 * from something else collects agreement for an ad that never existed, and this field is
 * honored literally at render time, so an invented line becomes a real ad nobody asked for.
 */
import { describe, it, expect } from "vitest";
import { checkAngles } from "../proposeAdAngles";

const ad = (over = {}) => ({
  angle: "Hands off", angle_strategy: "time_effort", buyer_reason: "no time", awareness: "solution_aware",
  hook: "Your ads shouldn't need you", primary_text: "Blot runs them for you every day.", headline: "Ads that run themselves",
  creative_source: "generate", asset_id: null, from_owner: false, picture_direction: "", ...over,
});
const research = { sections: { creatives: { shared: [{ asset_id: "a1" }] } } };
const said = (text) => [{ role: "user", content: text }];
const check = (ads, transcript = []) => checkAngles({ ads, research, transcript });

describe("a set that holds up", () => {
  it("passes a clean pair", () => {
    expect(check([ad(), ad({ angle: "Cost", angle_strategy: "cost_value", primary_text: "It costs less than an agency." })])).toEqual([]);
  });
});

describe("what the owner cannot see for themselves", () => {
  // Two ads on one motivation is a budget split, not a test: nothing distinguishes them.
  it("catches two ads attacking the same motivation", () => {
    const out = check([ad(), ad({ angle: "Also hands off", primary_text: "Different words, same case." })]);
    expect(out.join(" ")).toMatch(/same buyer motivation \(time_effort\)/);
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
});
