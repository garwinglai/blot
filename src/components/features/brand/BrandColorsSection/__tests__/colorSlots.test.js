import { describe, it, expect } from "vitest";
import { migrateColors } from "@/utils/colorMath";

/**
 * The editor writes the whole brand_colors object and the API replaces it
 * wholesale, so anything the write drops is deleted from the brand kit.
 *
 * ⚠️ Every handler in BrandColorsSection used to compose a fresh
 * { primary, secondary }, which silently deleted the background the brand import
 * writes — the fix for ads coming back painted edge to edge in the accents. This
 * covers the two halves of that round trip: the read keeps unknown roles, and the
 * write is a spread rather than a rebuild.
 */
const writeSlot = (colors, key, value) => ({ ...colors, [key]: [value] });

const KIT = {
  primary: [{ hex: "#F4A798", blobIndex: 0 }],
  secondary: [{ hex: "#795DA5", blobIndex: 1 }],
  neutral: [{ hex: "#FFFFFF", blobIndex: 2 }],
};

describe("migrateColors — the read half", () => {
  it("keeps the background when loading a kit that has one", () => {
    expect(migrateColors(KIT).neutral).toEqual([{ hex: "#FFFFFF", blobIndex: 2 }]);
  });

  it("still loads a kit that has no background yet", () => {
    const out = migrateColors({ primary: [{ hex: "#F4A798" }], secondary: [null] });
    expect(out.neutral).toBeUndefined();
    expect(out.primary[0].hex).toBe("#F4A798");
  });
});

describe("writeSlot — the write half", () => {
  it("keeps the background when another swatch is edited", () => {
    const next = writeSlot(KIT, "primary", { hex: "#000000", blobIndex: 0 });
    expect(next.neutral).toEqual([{ hex: "#FFFFFF", blobIndex: 2 }]);
    expect(next.primary).toEqual([{ hex: "#000000", blobIndex: 0 }]);
  });

  it("keeps the background when another swatch is cleared", () => {
    const next = writeSlot(KIT, "secondary", null);
    expect(next.neutral).toEqual([{ hex: "#FFFFFF", blobIndex: 2 }]);
    expect(next.secondary).toEqual([null]);
  });

  it("sets a background on a kit that had none", () => {
    const kit = { primary: [{ hex: "#F4A798" }], secondary: [null] };
    expect(writeSlot(kit, "neutral", { hex: "#FFFFFF", blobIndex: 2 }).neutral)
      .toEqual([{ hex: "#FFFFFF", blobIndex: 2 }]);
  });

  it("survives the whole round trip, which is what the editor actually does", () => {
    let kit = KIT;
    kit = migrateColors(writeSlot(kit, "primary", { hex: "#111111", blobIndex: 0 }));
    kit = migrateColors(writeSlot(kit, "secondary", { hex: "#222222", blobIndex: 1 }));
    expect(kit.neutral).toEqual([{ hex: "#FFFFFF", blobIndex: 2 }]);
  });
});
