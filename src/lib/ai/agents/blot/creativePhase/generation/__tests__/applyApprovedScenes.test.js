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
      angle_hash: "abc123",
      approved_at: "2026-08-11T00:00:00.000Z",
      source: "blot",
      // Null here rather than absent: this shot copies nothing, and saying so
      // explicitly is what lets the binding below clear a stale mapping.
      reference_asset_id: null,
      fidelity: null,
    });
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

    it("never touches a drop_in — it renders nothing, so no scene governs it", () => {
      const dropIn = { ...box(0), provided_image: { asset_id: "own-ad", use: "drop_in" } };
      const { boxes } = applyApprovedScenes(
        [dropIn],
        [approved(0, { reference_asset_id: "ref-a", fidelity: "exact" })],
      );
      expect(boxes[0].provided_image).toEqual({ asset_id: "own-ad", use: "drop_in" });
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
