/**
 * The assets step: what the owner already has, and what each piece is FOR.
 *
 * ⚠️ ONE PICTURE, THREE DIFFERENT ADS. The same image can be a finished ad to run
 * untouched, a layout to rebuild around their own product, or an idea worth borrowing —
 * and until this step existed the only way Blot knew which was meant was to guess from
 * whatever message the image happened to arrive with. Owner call 2026-09-21: ask, unless
 * they already said.
 */
import { describe, it, expect } from "vitest";
import { readCreativesRecord, creativesSettled, usesByAsset, providedCount, CREATIVE_USES, USE_TO_BINDING } from "../creativesRecord";
import { verifyCreativeUses, extractCreativeUses } from "../extractCreativeUses";
import { renderCreativesBlock } from "../../prompt/renderCreativesBlock";

const record = (over = {}) => ({ version: 1, product_id: "p1", at: "2026-09-21T00:00:00Z", images: [], ...over });
const shared = (...items) => ({ sections: { creatives: { shared: items } } });

describe("the record", () => {
  it("is scoped to one product and one shape, like every other campaign record", () => {
    expect(readCreativesRecord({ metadata: { campaign_creatives: record() } }, { productId: "p1" })).toBeTruthy();
    expect(readCreativesRecord({ metadata: { campaign_creatives: record() } }, { productId: "other" })).toBeNull();
    expect(readCreativesRecord({ metadata: { campaign_creatives: record({ version: 99 }) } }, { productId: "p1" })).toBeNull();
  });

  /**
   * ⚠️ "I HAVE NOTHING" IS AN ANSWER AND HAS TO BE STORABLE. Without a record for it the
   * step never closes: `resolveCampaignPhase` sends the turn straight back to assets, so
   * the owner is asked the same question every turn, forever.
   */
  it("counts an empty answer as settled", () => {
    expect(creativesSettled(record({ images: [] }))).toBe(true);
    expect(creativesSettled(null)).toBe(false);
    expect(providedCount(record({ images: [] }))).toBe(0);
  });

  it("reads back what each picture is for", () => {
    const r = record({ images: [{ asset_id: "a1", use: "run_as_is" }, { asset_id: "a2", use: "remake_for_product" }] });
    expect(usesByAsset(r).get("a2")).toBe("remake_for_product");
    expect(providedCount(r)).toBe(2);
  });

  // The three uses are the three real outcomes, and each binds to a different build path.
  it("binds each use to how the picture is actually made", () => {
    expect(CREATIVE_USES).toEqual(["run_as_is", "remake_for_product", "inspiration"]);
    expect(USE_TO_BINDING.run_as_is.creative_source).toBe("owner_asset");
    expect(USE_TO_BINDING.remake_for_product).toEqual({ creative_source: "owner_reference", fidelity: "exact" });
    expect(USE_TO_BINDING.inspiration).toEqual({ creative_source: "owner_reference", fidelity: "inspired" });
  });
});

describe("reading the answer out of what they said", () => {
  const pics = [{ asset_id: "a1", kind: "finished_ad" }, { asset_id: "clip", kind: "video_ad" }];
  const said = (over = {}) => verifyCreativeUses({ answered: true, has_nothing: false, choices: [], ...over }, pics);

  it("keeps a choice about a picture they really shared, with their words on it", () => {
    expect(said({ choices: [{ asset_id: "a1", use: "run_as_is", quote: "run as is" }] }))
      .toEqual([{ asset_id: "a1", use: "run_as_is", note: "run as is" }]);
  });

  /**
   * ⚠️ null AND [] ARE DIFFERENT ANSWERS AND COLLAPSING THEM BREAKS THE STEP. [] is "they
   * have nothing", which CLOSES the step; null is "they have not answered", which leaves
   * it open so they get asked. A step that treats silence as an answer builds on it.
   */
  it("tells nothing-to-use apart from not-answered", () => {
    expect(verifyCreativeUses({ answered: true, has_nothing: true, choices: [] }, pics)).toEqual([]);
    expect(verifyCreativeUses({ answered: false, has_nothing: false, choices: [] }, pics)).toBeNull();
    // Answered, but nothing usable survived: not an answer either.
    expect(said({ choices: [{ asset_id: "nope", use: "run_as_is", quote: "x" }] })).toBeNull();
  });

  // One image, one ad — the same picture spent twice is one ad copying another.
  it("spends a picture once", () => {
    const twice = [{ asset_id: "a1", use: "run_as_is", quote: "a" }, { asset_id: "a1", use: "inspiration", quote: "b" }];
    expect(said({ choices: twice })).toHaveLength(1);
  });

  /**
   * ⚠️ NO IMAGE MODEL RECREATES A CLIP. `applyAssetMapping` forces a video to drop_in
   * whatever this says, so recording anything else promises an ad that cannot be made —
   * and the owner only finds out when it arrives unchanged. Forced, not refused: the
   * owner wanting their video used is not an error.
   */
  it("forces a video to the one thing a video can do", () => {
    expect(said({ choices: [{ asset_id: "clip", use: "remake_for_product", quote: "rebuild it" }] })[0].use)
      .toBe("run_as_is");
  });
});

describe("what the ads step is told", () => {
  // The answer is collected one step earlier, and a tool result dies with its turn — so
  // without this block the step that writes the ads would be guessing again.
  it("says what each picture is for, with its meaning and not its id", () => {
    const out = renderCreativesBlock(
      record({ images: [{ asset_id: "a1", use: "remake_for_product", note: "make one like this for the candles" }] }),
      { sharedImages: [{ asset_id: "a1", url: "https://x/a1.png" }] },
    );
    expect(out).toContain("rebuilt around THEIR product, brand and words");
    expect(out).toContain("they said: make one like this for the candles");
    expect(out).toContain("https://x/a1.png");
    // The internal id is never spelled out as something to repeat.
    expect(out).not.toContain("remake_for_product");
  });

  it("says plainly when they have nothing, so nobody asks again", () => {
    const out = renderCreativesBlock(record({ images: [] }));
    expect(out).toContain("have nothing to use");
    expect(out).toContain("Do not ask again");
  });

  it("renders nothing before the question has been answered", () => {
    expect(renderCreativesBlock(null)).toBe("");
  });
});

/**
 * ⚠️⚠️ THE ASSETS STEP ASKS TWO THINGS NOW, AND ONLY ONE OF THEM CLOSED IT.
 *
 * Since 2026-09-25 the message also asks whether there is anything they want the picture
 * itself to show. An owner with no images who answers only that one was reading as "a
 * message about something else", so the extractor returned null, the step stayed open, and
 * the phase stayed on ASSETS — which carries no tools and no forced call. The turn then
 * wrote two finished-looking ads in prose that were recorded nowhere.
 *
 * Dogfooded through the browser, conversation db9c9885: the owner typed "On the right, a
 * Blot-made ad for a coffee roaster shown inside a phone. On the left, say Meta ads on
 * autopilot on a flat violet field." and got a set of ads that did not exist.
 */
describe("the assets step closes on either question", () => {
  const promptFor = async ({ shared = [], transcript = [] }) => {
    let seen = "";
    await extractCreativeUses({
      transcript, shared,
      generate: async (_tier, { prompt }) => { seen = prompt; return { object: { answered: false, has_nothing: false, choices: [] } }; },
    });
    return seen;
  };

  it("tells the reader that art direction with nothing shared is an answer", async () => {
    const prompt = await promptFor({ shared: [] });
    expect(prompt).toContain("describing what the picture should show while sharing nothing");
    expect(prompt).toContain("has_nothing is true");
  });

  /**
   * ⚠️ AND IT STILL LEAVES THE STEP OPEN WHEN THEY ARE NOT DONE. "Hold on, let me find one"
   * is the case `null` exists for; collapsing it into an answer is how a step starts
   * building on silence.
   */
  it("keeps the still-looking case open", async () => {
    const prompt = await promptFor({ shared: [] });
    expect(prompt).toContain("still looking for one, leaves it open");
  });

  /**
   * ⚠️ SCOPED TO THE NO-PICTURES BRANCH. With images on the table this step is about which
   * picture gets which use, and art direction is still not an answer to that. That prompt
   * must stay byte-identical or a business that shared an ad gets its answer misread.
   */
  it("says none of that when they actually shared a picture", async () => {
    const prompt = await promptFor({ shared: [{ asset_id: "a1", kind: "finished_ad", shows: "a mug" }] });
    expect(prompt).toContain("Work out what they have said should happen to each one");
    expect(prompt).not.toContain("describing what the picture should show");
    expect(prompt).not.toContain("Either one answers this step");
  });

  // The state machine is unchanged: answered+has_nothing is an empty list, which settles.
  it("still records an empty list as the settling answer", () => {
    expect(verifyCreativeUses({ answered: true, has_nothing: true, choices: [] }, [])).toEqual([]);
    expect(verifyCreativeUses({ answered: false, has_nothing: false, choices: [] }, [])).toBe(null);
  });
});
