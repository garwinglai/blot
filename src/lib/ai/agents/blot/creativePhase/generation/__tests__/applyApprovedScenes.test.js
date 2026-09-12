/**
 * The transfer: owner-approved pictures move from the conversation onto the cohort
 * boxes when build_campaign seeds them (issue #8).
 *
 * The approval beat runs during planning, before the plan row and cohort exist, so
 * the scenes park on `conversations.metadata`. This is the same shape as
 * applyAssetMapping turning an asset_mapping entry into `provided_image`.
 */

import { describe, it, expect } from "vitest";
import { applyApprovedScenes } from "../seedCohort";

const box = (adIndex) => ({ ad_index: adIndex, angle: { label: "x" }, provided_image: null });
const approved = (adIndex, over = {}) => ({
  ad_index: adIndex,
  scene: `an approved shot for ad ${adIndex}`,
  angle_hash: "abc123",
  approved_at: "2026-08-11T00:00:00.000Z",
  source: "blot",
  ...over,
});

describe("applyApprovedScenes", () => {
  it("puts each approved scene on its box, matched by ad_index", () => {
    const { boxes, applied, missing } = applyApprovedScenes([box(0), box(1)], [approved(1), approved(0)]);
    expect(applied).toBe(2);
    expect(missing).toEqual([]);
    expect(boxes[0].approved_scene.scene).toBe("an approved shot for ad 0");
    expect(boxes[1].approved_scene.scene).toBe("an approved shot for ad 1");
  });

  it("carries the hash and timestamp so the box can be audited later", () => {
    const { boxes } = applyApprovedScenes([box(0)], [approved(0)]);
    expect(boxes[0].approved_scene).toEqual({
      scene: "an approved shot for ad 0",
      on_image_text: null,
      angle_hash: "abc123",
      approved_at: "2026-08-11T00:00:00.000Z",
      source: "blot",
      // Null here rather than absent: this shot copies nothing, and saying so
      // explicitly is what lets the binding below clear a stale mapping.
      reference_asset_id: null,
      fidelity: null,
      register: null,
      register_source: null,
      // ⚠️ THE THIRD WHITELIST THESE DIED IN. finish, type_setting and evidence were
      // added to proposeAdScenes' return and to normalizeScene, and this rebuild ate
      // them anyway — the live row came back carrying none of the three. Asserted
      // exhaustively here on purpose: toEqual is what catches the next field someone
      // adds upstream and forgets to carry through this function.
      finish: null,
      type_setting: null,
      evidence: null,
      // Whose the words are. Blot's own line gets re-checked against the agreed
      // hook at build; the owner's never does.
      words_are_the_owners: false,
    });
  });

  // ⚠️ HALF AN INSTRUMENT IS NOT AN INSTRUMENT. register_source was added to the scene
  // and not to the box, so the conversation knew Blot had CHOSEN its shots while
  // creative_cohort_drafts — the rows a learning pass actually reads — held null.
  it("carries how the shot was chosen, not just which", () => {
    const { boxes } = applyApprovedScenes(
      [box(0)],
      [approved(0, { register: "conversation", register_source: "chosen" })],
    );
    expect(boxes[0].approved_scene.register_source).toBe("chosen");
  });

  /**
   * ⚠️ THE SHOT TYPE HAS TO REACH THE CREATIVE. It is the biggest lever on whether a
   * picture stops a scroll, and until 2026-08-19 it was computed in propose_ad_scenes and
   * dropped — so nothing could report which shots shipped, and no learning pass could ask
   * which ones worked. Riding on approved_scene puts it in creative_cohort_drafts next to
   * the asset it produced, with no schema change.
   */
  it("carries the register onto the box, so the shot that made the ad is on record", () => {
    const { boxes } = applyApprovedScenes(
      [box(0)],
      [approved(0, { register: "the stand-in object" })],
    );
    expect(boxes[0].approved_scene.register).toBe("the stand-in object");
  });

  // ⚠️ A DRAFT IS NOT CONSENT. propose_ad_scenes parks drafts in the same place, so
  // the transfer must require the approval stamp or the gate leaks.
  it("ignores a drafted scene that was never approved", () => {
    const { boxes, applied, missing } = applyApprovedScenes([box(0)], [approved(0, { approved_at: null })]);
    expect(applied).toBe(0);
    expect(missing).toEqual([0]);
    expect(boxes[0].approved_scene).toBeNull();
  });

  it("ignores an approval with no scene text", () => {
    const { applied, missing } = applyApprovedScenes([box(0)], [approved(0, { scene: "" })]);
    expect(applied).toBe(0);
    expect(missing).toEqual([0]);
  });

  it("reports boxes with no approval as missing rather than inventing one", () => {
    const { boxes, applied, missing } = applyApprovedScenes([box(0), box(1), box(2)], [approved(1)]);
    expect(applied).toBe(1);
    expect(missing).toEqual([0, 2]);
    expect(boxes[0].approved_scene).toBeNull();
    expect(boxes[2].approved_scene).toBeNull();
  });

  it("reports every box as missing when there are no approvals at all", () => {
    const { missing } = applyApprovedScenes([box(0), box(1)], []);
    expect(missing).toEqual([0, 1]);
  });

  it("leaves non-binding box fields untouched", () => {
    const { boxes } = applyApprovedScenes([box(0)], [approved(0)]);
    expect(boxes[0].angle).toEqual({ label: "x" });
    expect(boxes[0].ad_index).toBe(0);
  });

  // ── The approved scene is the authority on what the box copies ──
  //
  // asset_mapping is a second, independent guess build_campaign makes about the same
  // question. When the two disagree the owner's approval wins, because it is the one
  // they actually read back and confirmed. Dogfooded 2026-08-13: they disagreed, the
  // mapping won, and one box was told to "copy your shared ad exactly" with no image
  // attached — the model invented a different company to fill the gap.
  describe("reference binding", () => {
    it("carries the approved reference and fidelity onto the box", () => {
      const { boxes } = applyApprovedScenes(
        [box(0)],
        [approved(0, { reference_asset_id: "ref-a", fidelity: "exact" })],
      );
      expect(boxes[0].approved_scene.reference_asset_id).toBe("ref-a");
      expect(boxes[0].approved_scene.fidelity).toBe("exact");
    });

    it("binds the approved reference when asset_mapping missed it entirely", () => {
      // The box 0 failure: scene says copy it, provided_image is null.
      const { boxes } = applyApprovedScenes(
        [box(0)],
        [approved(0, { reference_asset_id: "ref-a", fidelity: "exact" })],
      );
      expect(boxes[0].provided_image).toEqual({ asset_id: "ref-a", use: "replicate" });
    });

    it("overrides a mapping that bound the WRONG image to this ad", () => {
      // The box 1 failure: the mapping put ad 0's reference on ad 1.
      const wrong = { ...box(1), provided_image: { asset_id: "ref-a", use: "replicate" } };
      const { boxes } = applyApprovedScenes(
        [wrong],
        [approved(1, { reference_asset_id: "ref-b", fidelity: "exact" })],
      );
      expect(boxes[0].provided_image).toEqual({ asset_id: "ref-b", use: "replicate" });
    });

    it("maps inspired fidelity to like_this, not replicate", () => {
      const { boxes } = applyApprovedScenes(
        [box(0)],
        [approved(0, { reference_asset_id: "ref-a", fidelity: "inspired" })],
      );
      expect(boxes[0].provided_image).toEqual({ asset_id: "ref-a", use: "like_this" });
    });

    it("clears a mapped image when the owner approved a from-scratch shot", () => {
      const mapped = { ...box(0), provided_image: { asset_id: "ref-a", use: "replicate" } };
      const { boxes } = applyApprovedScenes([mapped], [approved(0)]);
      expect(boxes[0].provided_image).toBeNull();
    });

    it("leaves a drop_in alone when the owner approved a shot AGAINST an image", () => {
      // It renders nothing, so the fidelity has nothing to govern, and clearing it
      // would regenerate the owner's own finished ad.
      const dropIn = { ...box(0), provided_image: { asset_id: "own-ad", use: "drop_in" } };
      const { boxes } = applyApprovedScenes(
        [dropIn],
        [approved(0, { reference_asset_id: "ref-a", fidelity: "exact" })],
      );
      expect(boxes[0].provided_image).toEqual({ asset_id: "own-ad", use: "drop_in" });
    });

    // ⚠️ THE AD THAT SHIPPED WRONG (live 2026-08-14). The drop_in exemption was an
    // early return over this whole block, so it also swallowed the clearing branch.
    // Box 1's approved scene was an invented status card with no reference at all,
    // and a drop_in of AD 0's reference had been duplicated onto it. The exemption
    // protected that binding: the ad published a verbatim copy of another ad's
    // reference and the ~1,900-character shot the owner read was never rendered.
    // drop_in generates nothing, so there was no render to look wrong.
    it("clears a drop_in that is really ANOTHER ad's approved reference", () => {
      const boxes0 = { ...box(0), provided_image: { asset_id: "ref-a", use: "replicate" } };
      const boxes1 = { ...box(1), provided_image: { asset_id: "ref-a", use: "drop_in" } };
      const { boxes } = applyApprovedScenes(
        [boxes0, boxes1],
        [approved(0, { reference_asset_id: "ref-a", fidelity: "exact" }), approved(1)],
      );
      // Ad 0 keeps it, as the owner approved.
      expect(boxes[0].provided_image).toEqual({ asset_id: "ref-a", use: "replicate" });
      // Ad 1 does not, and renders the shot the owner actually read.
      expect(boxes[1].provided_image).toBeNull();
      expect(boxes[1].approved_scene.scene).toBe("an approved shot for ad 1");
    });

    // ⚠️ AND THE ORDINARY CASE MUST SURVIVE IT. Dogfooded 2026-08-14 right after the
    // rule above went in: the owner said "run this creative as-is for the automation
    // angle", the scene gate drafted a picture for that ad anyway (it cannot say
    // "nothing will be drawn here"), and a from-scratch-approval rule threw the
    // drop-in away and generated over the creative they asked to run untouched.
    it("keeps a drop_in no other ad claims, even on a from-scratch approval", () => {
      const dropIn = { ...box(0), provided_image: { asset_id: "their-own-ad", use: "drop_in" } };
      const other = { ...box(1), provided_image: null };
      const { boxes } = applyApprovedScenes(
        [dropIn, other],
        [approved(0), approved(1, { reference_asset_id: "a-different-ref", fidelity: "inspired" })],
      );
      expect(boxes[0].provided_image).toEqual({ asset_id: "their-own-ad", use: "drop_in" });
    });

    it("leaves a box with no approved scene alone", () => {
      const mapped = { ...box(1), provided_image: { asset_id: "ref-a", use: "replicate" } };
      const { boxes } = applyApprovedScenes([mapped], [approved(0)]);
      expect(boxes[0].provided_image).toEqual({ asset_id: "ref-a", use: "replicate" });
      expect(boxes[0].approved_scene).toBeNull();
    });
  });

  it("is pure — the input boxes are not mutated", () => {
    const input = [box(0)];
    applyApprovedScenes(input, [approved(0)]);
    expect(input[0].approved_scene).toBeUndefined();
  });

  it("survives a null or empty box list", () => {
    expect(applyApprovedScenes([], [approved(0)]).boxes).toEqual([]);
    expect(applyApprovedScenes(null, [approved(0)]).boxes).toBeNull();
  });
});

describe("applyApprovedScenes — the words on the picture", () => {
  /**
   * ⚠️ Left off the box, a replication falls back to the Meta copy headline and the
   * wording the owner approved never reaches the ad. Live 2026-08-19: the scene said
   * "Keep the headline exactly as: Meta campaigns that run themselves" and the ad
   * rendered "One chat runs your whole Meta campaign".
   */
  it("carries the approved words onto the box", () => {
    const { boxes } = applyApprovedScenes(
      [box(0)],
      [{ ...approved(0), on_image_text: "Meta campaigns that run themselves" }],
    );
    expect(boxes[0].approved_scene.on_image_text).toBe("Meta campaigns that run themselves");
  });

  it("is null when the shot carries no words of its own", () => {
    const { boxes } = applyApprovedScenes([box(0)], [approved(0)]);
    expect(boxes[0].approved_scene.on_image_text).toBeNull();
  });
});

/**
 * ⚠️ ONE APPROVAL AWAY FROM RUNNING A COMPETITOR'S AD. Live 2026-08-19, plan 3dc9cfc8:
 * the owner asked ad 1 to copy a shared Lumi AI ad with Blot's branding. The approved
 * scene recorded exactly that (fidelity "exact", the reference bound), the box kept
 * `use: "drop_in"`, and the ad shipped as the UNMODIFIED competitor file — Lumi's logo,
 * wordmark, tagline and blue. `owner === b.ad_index` was being read as confirmation of
 * the drop-in when it is the opposite: this ad's own scene claiming the image is what a
 * replication looks like.
 */
describe("a replication brief against a drop-in", () => {
  const ref = "asset-lumi";
  const dropIn = (over = {}) => ({ ad_index: 0, provided_image: { asset_id: ref, use: "drop_in" }, ...over });

  it("turns the drop-in into a replication when the scene names a fidelity", () => {
    const { boxes } = applyApprovedScenes(
      [dropIn()],
      [approved(0, { reference_asset_id: ref, fidelity: "exact" })],
    );
    expect(boxes[0].provided_image).toEqual({ asset_id: ref, use: "replicate" });
  });

  it("uses like_this for an inspired restaging", () => {
    const { boxes } = applyApprovedScenes(
      [dropIn()],
      [approved(0, { reference_asset_id: ref, fidelity: "inspired" })],
    );
    expect(boxes[0].provided_image.use).toBe("like_this");
  });

  // ⚠️ THE CASE THIS MUST NOT BREAK. "Run this creative as-is" still gets a scene
  // drafted for it — the scene gate cannot say "nothing will be drawn here" — but that
  // scene carries no fidelity, so the owner's own finished ad is left alone.
  it("leaves a real drop-in alone when the scene names no fidelity", () => {
    const { boxes } = applyApprovedScenes([dropIn()], [approved(0)]);
    expect(boxes[0].provided_image).toEqual({ asset_id: ref, use: "drop_in" });
  });
});
