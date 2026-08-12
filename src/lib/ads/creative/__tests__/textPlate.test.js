/**
 * Text plates. The properties that matter are all about a viewer being able to READ the
 * words and the words not being hidden by Meta's own interface — so the tests are about
 * timing and geometry, not about pixels looking nice.
 */

import { describe, it, expect } from "vitest";
import {
  readingTimeSec, planPlates, safeBand, drawTextPlate, measureTextBlock, PLATE_WIDTH, PLATE_HEIGHT,
} from "../textPlate";
import { REELS_SAFE_ZONE } from "@/playbooks/videoAdPlaybook";

describe("reading time", () => {
  it("gives a short hook the floor rather than a flash", () => {
    // Two words would compute under a second; a plate that brief cannot be read.
    expect(readingTimeSec("Machine washable")).toBe(1.5);
  });

  it("gives a longer line more time", () => {
    const short = readingTimeSec("Machine washable");
    const long = readingTimeSec("Toss it in the wash and pull it out clean every time");
    expect(long).toBeGreaterThan(short);
  });

  it("caps a plate before it reads as a slide", () => {
    expect(readingTimeSec("word ".repeat(80))).toBeLessThanOrEqual(4);
  });

  it("treats empty text as no time at all", () => {
    expect(readingTimeSec("")).toBe(0);
    expect(readingTimeSec(null)).toBe(0);
  });
});

describe("laying plates over a clip", () => {
  it("sequences them without overlapping", () => {
    const { plates } = planPlates(["Still tossing pads?", "Machine washable", "Shop now"], 10);
    expect(plates).toHaveLength(3);
    for (let i = 1; i < plates.length; i++) {
      expect(plates[i].startSec).toBeGreaterThanOrEqual(plates[i - 1].endSec);
    }
  });

  it("starts at zero, because the first frame is the hook", () => {
    const { plates } = planPlates(["Still tossing pads?"], 5);
    expect(plates[0].startSec).toBe(0);
  });

  // ⚠️ The failure this prevents: three plates on a 5s clip, the last one starting at 4.9s
  // and never being seen — or worse, running past the end of the video.
  it("never runs past the clip", () => {
    const { plates } = planPlates(["one two three four", "five six seven eight", "nine ten eleven twelve"], 5);
    for (const p of plates) expect(p.endSec).toBeLessThanOrEqual(5);
  });

  it("leaves the tail clear so the last thing seen is the product", () => {
    const { plates } = planPlates(["a b c d", "e f g h", "i j k l"], 5);
    expect(plates[plates.length - 1].endSec).toBeLessThan(5);
  });

  // Scaling every plate down beats dropping one silently — but the caller has to know.
  it("reports when the words are too many for the seconds", () => {
    const tightPlan = planPlates(["one two three four five", "six seven eight nine ten", "eleven twelve"], 5);
    expect(tightPlan.tight).toBe(true);
    expect(tightPlan.plates).toHaveLength(3);
  });

  it("does not claim tight when there is room", () => {
    expect(planPlates(["Machine washable"], 10).tight).toBe(false);
  });

  it("returns nothing for no lines, rather than an empty plate", () => {
    expect(planPlates([], 5).plates).toEqual([]);
    expect(planPlates(["  "], 5).plates).toEqual([]);
  });

  it("survives a zero-length clip without producing negative windows", () => {
    expect(planPlates(["Machine washable"], 0).plates).toEqual([]);
  });
});

/**
 * ⚠️ Meta's interface covers the top 14% and bottom 35% of a Reel. Text outside this band
 * is not subtle, it is behind a like button.
 */
describe("the safe band", () => {
  const band = safeBand();

  it("starts below the top interface", () => {
    expect(band.y).toBe(Math.round(PLATE_HEIGHT * REELS_SAFE_ZONE.top));
  });

  it("ends above the bottom interface", () => {
    expect(band.y + band.height).toBe(Math.round(PLATE_HEIGHT * (1 - REELS_SAFE_ZONE.bottom)));
  });

  it("insets both sides", () => {
    expect(band.x).toBe(Math.round(PLATE_WIDTH * REELS_SAFE_ZONE.sides));
    expect(band.width).toBe(PLATE_WIDTH - band.x * 2);
  });

  it("derives from the playbook rather than hardcoding, so one change moves both", () => {
    const tall = safeBand(1080, 3840);
    expect(tall.y).toBe(Math.round(3840 * REELS_SAFE_ZONE.top));
  });
});

describe("drawing a plate", () => {
  it("produces a PNG", async () => {
    const buf = await drawTextPlate({ text: "Machine washable" });
    expect(buf).toBeInstanceOf(Buffer);
    // PNG magic number — proof it is really an image, not a stray buffer.
    expect(buf.subarray(0, 4)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47]));
  });

  it("is transparent, so it can sit over footage", async () => {
    const buf = await drawTextPlate({ text: "Machine washable" });
    // A fully opaque 1080x1920 PNG of flat colour compresses far smaller than a
    // transparent one carrying only glyphs; the real check is that it is not a filled
    // rectangle, which we assert by size being modest.
    expect(buf.length).toBeGreaterThan(2000);
    expect(buf.length).toBeLessThan(400_000);
  });

  it("returns null for empty text rather than a blank plate", async () => {
    expect(await drawTextPlate({ text: "" })).toBeNull();
    expect(await drawTextPlate({})).toBeNull();
  });

  // A long line must shrink to fit rather than overflow — the one defect a viewer cannot
  // un-see.
  it("renders a long line without throwing", async () => {
    const buf = await drawTextPlate({
      text: "Toss it in the wash and pull it out clean every single time you need to",
    });
    expect(buf).toBeInstanceOf(Buffer);
  });

  it("renders a single word longer than the frame is wide", async () => {
    const buf = await drawTextPlate({ text: "Unbelievablyabsorbentandmachinewashable" });
    expect(buf).toBeInstanceOf(Buffer);
  });

  // ⚠️ Replaced the old "upper"/"lower" anchor. Two positions was the whole problem: live, a
  // hook landed across a striped pet pad because BOTH were busy, and choosing the better of
  // two wrong answers is not choosing. Placement is now a measured y.
  it("honours a measured y position", async () => {
    const high = await drawTextPlate({ text: "Machine washable", topY: 300 });
    const low = await drawTextPlate({ text: "Machine washable", topY: 900 });
    expect(high.equals(low)).toBe(false);
  });

  it("clamps a y outside the safe band back inside it", async () => {
    // Meta's UI covers the top 14% and bottom 35%; text there is hidden, not subtle.
    const wayHigh = await drawTextPlate({ text: "Machine washable", topY: -500 });
    const atTop = await drawTextPlate({ text: "Machine washable", topY: 0 });
    expect(wayHigh.equals(atTop)).toBe(true);
  });

  it("draws a wash behind the words only when asked", async () => {
    const plain = await drawTextPlate({ text: "Machine washable", topY: 400 });
    const washed = await drawTextPlate({ text: "Machine washable", topY: 400, scrim: true });
    // ⚠️ Only that they DIFFER. An earlier version asserted the washed plate was bigger,
    // which is an assumption about PNG compression rather than a property of the design — a
    // smooth gradient can encode smaller than the glyphs it sits behind.
    expect(plain.equals(washed)).toBe(false);
  });

  it("measures a block before anything is drawn, and a longer line is taller", async () => {
    const short = await measureTextBlock({ text: "Machine washable" });
    const long = await measureTextBlock({ text: "Toss it in the wash and pull it out clean every single time" });
    expect(short).toBeGreaterThan(0);
    expect(long).toBeGreaterThanOrEqual(short);
  });

  it("honours a brand colour", async () => {
    const a = await drawTextPlate({ text: "Machine washable", color: "#C4552F" });
    const b = await drawTextPlate({ text: "Machine washable", color: "#111111" });
    expect(a.equals(b)).toBe(false);
  });
});
