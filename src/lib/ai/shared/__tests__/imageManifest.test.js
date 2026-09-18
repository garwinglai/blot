import { describe, it, expect } from "vitest";
import { buildImageManifest, renderImageManifest, resolveImageByName, IMAGE_ROLE } from "../imageManifest";

const userMsg = (metadata) => ({ role: "user", content: "hi", metadata });
const A = "https://s/storage/v1/object/assets/u1/nike.jpg?token=aaa";
const B = "https://s/storage/v1/object/assets/u1/adidas.jpg?token=bbb";
const C = "https://s/storage/v1/object/assets/u1/bottle.jpg?token=ccc";

describe("the conversation's named image list", () => {
  it("names every image and numbers the turn it arrived on", () => {
    const m = buildImageManifest({
      history: [
        userMsg({ image_urls: [A], image_names: ["nike.jpg"], reference_image_urls: [A] }),
        { role: "assistant", content: "ok" },
        userMsg({ image_urls: [B], image_names: ["adidas.jpg"], reference_image_urls: [B] }),
      ],
      imageUrls: [C],
      imageNames: ["bottle.jpg"],
    });
    expect(m.map((e) => [e.name, e.turn, e.role])).toEqual([
      ["nike.jpg", 1, IMAGE_ROLE.REFERENCE],
      ["adidas.jpg", 2, IMAGE_ROLE.REFERENCE],
      ["bottle.jpg", 3, IMAGE_ROLE.OWN],
    ]);
    expect(m[2].isCurrentTurn).toBe(true);
    expect(m[0].isCurrentTurn).toBe(false);
  });

  /**
   * ⚠️ THE WHOLE POINT. An image the owner moved on from is still in the list,
   * so "go back to the first one" has something to resolve against. Replacing a
   * reference must never erase the one it replaced.
   */
  it("keeps a retracted reference addressable", () => {
    const m = buildImageManifest({
      history: [userMsg({ image_urls: [A], image_names: ["nike.jpg"], reference_image_urls: [A] })],
      imageUrls: [B],
      imageNames: ["adidas.jpg"],
      referenceImageUrls: [B],
    });
    expect(resolveImageByName(m, "nike.jpg")?.url).toBe(A);
    expect(resolveImageByName(m, "adidas.jpg")?.url).toBe(B);
  });

  /** Two ads from the same brand, different turns, both called "nike.jpg". */
  it("disambiguates a repeated name by its turn", () => {
    const other = "https://s/storage/v1/object/assets/u1/nike-2.jpg?token=zzz";
    const m = buildImageManifest({
      history: [
        userMsg({ image_urls: [A], image_names: ["nike.jpg"] }),
        userMsg({ image_urls: [other], image_names: ["nike.jpg"] }),
      ],
    });
    /**
     * ⚠️ BOTH SIDES CARRY THE TURN. Suffixing only the second would leave the
     * first holding the bare name, so it reads as the real "nike.jpg" and the
     * other as some variant of it. When a name is shared, neither owns it.
     */
    expect(m.map((e) => e.name)).toEqual(["nike.jpg (turn 1)", "nike.jpg (turn 2)"]);
    expect(resolveImageByName(m, "nike.jpg (turn 1)")?.url).toBe(A);
    expect(resolveImageByName(m, "nike.jpg (turn 2)")?.url).toBe(other);
    // A bare name is still answerable, and means the most recent of them.
    expect(resolveImageByName(m, "nike.jpg")?.url).toBe(other);
  });

  /** One holder of a name keeps it clean — no turn suffix on an uncontested name. */
  it("leaves an uncontested name alone", () => {
    const m = buildImageManifest({
      history: [
        userMsg({ image_urls: [A], image_names: ["nike.jpg"] }),
        userMsg({ image_urls: [B], image_names: ["adidas.jpg"] }),
      ],
    });
    expect(m.map((e) => e.name)).toEqual(["nike.jpg", "adidas.jpg"]);
  });

  /**
   * ⚠️ Signed tokens rotate, so the SAME picture reaching a later turn under a
   * fresh url is not a second image. Dedup by storage path, keep the first name
   * the owner learned, and carry the freshest url forward.
   */
  it("treats the same image re-signed as one entry", () => {
    const resigned = "https://s/storage/v1/object/assets/u1/nike.jpg?token=NEW";
    const m = buildImageManifest({
      history: [userMsg({ image_urls: [A], image_names: ["nike.jpg"] })],
      imageUrls: [resigned],
      imageNames: ["nike.jpg"],
    });
    expect(m).toHaveLength(1);
    expect(m[0].name).toBe("nike.jpg");
    expect(m[0].url).toBe(resigned);
    expect(m[0].isCurrentTurn).toBe(true);
  });

  it("falls back to the filename when an older message stored no names", () => {
    const m = buildImageManifest({ history: [userMsg({ image_urls: [A] })] });
    expect(m[0].name).toBe("nike.jpg");
  });

  it("ignores assistant messages and messages with no images", () => {
    const m = buildImageManifest({
      history: [{ role: "assistant", metadata: { image_urls: [A] } }, userMsg({})],
    });
    expect(m).toEqual([]);
  });
});

describe("what Blot reads", () => {
  const m = buildImageManifest({
    history: [userMsg({ image_urls: [A], image_names: ["nike.jpg"], reference_image_urls: [A] })],
    imageUrls: [C],
    imageNames: ["bottle.jpg"],
  });

  it("lists newest first, since that is what is usually meant", () => {
    const out = renderImageManifest(m);
    expect(out.indexOf("bottle.jpg")).toBeLessThan(out.indexOf("nike.jpg"));
  });

  it("says which turn each came from, and which is on this message", () => {
    const out = renderImageManifest(m);
    expect(out).toContain('"nike.jpg" — reference ad, shared on turn 1');
    expect(out).toContain('"bottle.jpg" — your own image, attached to this message');
  });

  /** A list alone lets Blot be wrong silently; naming its pick makes it correctable. */
  it("tells Blot to resolve by name and say which it chose", () => {
    const out = renderImageManifest(m);
    expect(out).toContain("the first one");
    expect(out).toContain("Say which one you chose, by name");
  });

  it("renders nothing when no image has been shared", () => {
    expect(renderImageManifest([])).toBe("");
    expect(renderImageManifest(null)).toBe("");
  });
});

describe("resolving the name Blot says", () => {
  const m = buildImageManifest({ imageUrls: [A], imageNames: ["nike.jpg"] });

  it("tolerates the # the owner types, case and quotes", () => {
    for (const n of ["nike.jpg", "#nike.jpg", "NIKE.JPG", '"nike.jpg"']) {
      expect(resolveImageByName(m, n)?.url).toBe(A);
    }
  });

  /** An unknown name is null, never a guess — the caller says what it has instead. */
  it("refuses to guess at a name it does not have", () => {
    expect(resolveImageByName(m, "puma.jpg")).toBeNull();
    expect(resolveImageByName(m, "")).toBeNull();
    expect(resolveImageByName([], "nike.jpg")).toBeNull();
  });
});
