import { describe, it, expect } from "vitest";
import { buildPatches, affectedFieldKeys } from "../applyRegeneration";

describe("buildPatches", () => {
  it("collapses every copy field into ONE copy patch", () => {
    // Three separate PATCHes to the `copy` row would race and the last writer
    // would win, silently dropping the other two.
    const patches = buildPatches([
      { kind: "copy", field: "headline", current: "Old headline", proposed: "New headline" },
      { kind: "copy", field: "primary_text", current: "Old body", proposed: "New body" },
      { kind: "copy", field: "description", current: "", proposed: "New desc" },
    ]);
    expect(patches).toHaveLength(1);
    expect(patches[0].row_key).toBe("copy");
    expect(patches[0].value).toEqual({
      headlines: [{ text: "New headline", length: 12 }],
      primary_texts: [{ text: "New body", length: 8 }],
      descriptions: [{ text: "New desc", length: 8 }],
    });
  });

  it("guards each patch with the value the proposal was drafted against", () => {
    // Without this the write is a blind overwrite: approving a card drafted
    // before the user hand-edited the field silently discards their edit.
    const [copyPatch] = buildPatches([
      { kind: "copy", field: "headline", current: "Old headline", proposed: "New headline" },
    ]);
    expect(copyPatch.if_matches).toEqual({ headline: "Old headline" });
  });

  it("names only the copy slots it touches in the baseline", () => {
    // A headline swap must not 409 because the user edited the description.
    const [copyPatch] = buildPatches([
      { kind: "copy", field: "headline", current: "Old", proposed: "New" },
    ]);
    expect(Object.keys(copyPatch.if_matches)).toEqual(["headline"]);
  });

  it("keeps cta on its own row, with its own baseline", () => {
    const patches = buildPatches([
      { kind: "copy", field: "headline", current: "Old", proposed: "Hi" },
      { kind: "copy", field: "cta", current: "LEARN_MORE", proposed: "SHOP_NOW" },
    ]);
    expect(patches).toEqual([
      {
        row_key: "copy",
        value: { headlines: [{ text: "Hi", length: 2 }] },
        if_matches: { headline: "Old" },
      },
      { row_key: "cta", value: "SHOP_NOW", if_matches: "LEARN_MORE" },
    ]);
  });

  it("guards media with the asset ids it was drafted against", () => {
    expect(buildPatches([{ kind: "media", asset_id: "a2", current: "a1" }])).toEqual([
      { row_key: "asset", value: "a2", if_matches: "a1" },
    ]);
    const cards = [{ asset_id: "c3" }, { asset_id: "c4" }];
    expect(buildPatches([{ kind: "media", cards, current: ["c1", "c2"] }])).toEqual([
      { row_key: "cards", value: cards, if_matches: ["c1", "c2"] },
    ]);
  });

  it("writes the new picture's angle after its image, so a second regenerate starts from it", () => {
    const angle = { label: "Sockless", hook: "Soft enough.", design: { picture: "Socks kicked off by the shoes" } };
    expect(buildPatches([{ kind: "media", asset_id: "a2", current: "a1", overlay: null, angle }]).map((p) => p.row_key)).toEqual(["asset", "overlay", "angle"]);
    expect(buildPatches([{ kind: "media", asset_id: "a2", current: "a1", angle }])[1]).toEqual({ row_key: "angle", value: angle });
  });

  it("drops the guard on force, for a conflict the user has seen and chosen", () => {
    const patches = buildPatches(
      [{ kind: "copy", field: "headline", current: "Old", proposed: "New" }],
      { force: true },
    );
    expect(patches[0]).not.toHaveProperty("if_matches");
  });

  it("emits nothing when the user unchecked everything", () => {
    expect(buildPatches([])).toEqual([]);
  });
});

describe("affectedFieldKeys", () => {
  it("maps changes to the keys the editor's updating state listens for", () => {
    expect(
      affectedFieldKeys([
        { kind: "copy", field: "headline" },
        { kind: "media", asset_id: "a1" },
        { kind: "media", cards: [] },
      ]),
    ).toEqual(["headline", "asset", "cards"]);
  });
});

describe("overlay rides with an approved image", () => {
  it("writes the new picture's words AFTER the image, so a refused image write stops both", () => {
    const patches = buildPatches([
      { kind: "media", asset_id: "new-asset", current: "old-asset", overlay: { text: "25% OFF" } },
    ]);
    expect(patches.map((p) => p.row_key)).toEqual(["asset", "overlay"]);
    expect(patches[1].value).toEqual({ text: "25% OFF" });
  });

  it("emits no overlay patch when the words didn't change", () => {
    const patches = buildPatches([{ kind: "media", asset_id: "new-asset", current: "old-asset" }]);
    expect(patches.map((p) => p.row_key)).toEqual(["asset"]);
  });

  it("writes a null overlay when the redraw wrote words we can't read back", () => {
    const patches = buildPatches([
      { kind: "media", asset_id: "new-asset", current: "old-asset", overlay: null },
    ]);
    expect(patches.map((p) => p.row_key)).toEqual(["asset", "overlay"]);
    expect(patches[1].value).toBeNull();
  });

  it("leaves the overlay patch unguarded — it belongs to the image we just wrote", () => {
    const [, overlay] = buildPatches([
      { kind: "media", asset_id: "a", current: "b", overlay: { text: "x" } },
    ]);
    expect(overlay.if_matches).toBeUndefined();
  });
});
