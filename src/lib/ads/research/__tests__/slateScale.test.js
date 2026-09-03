import { describe, expect, it } from "vitest";
import { axisMarks, axisSpan, daysRunning, slateRows } from "../slateScale";

const NOW = Date.parse("2026-09-02T12:00:00Z");
const at = (started_on, over = {}) => ({ started_on, media_type: "image", displayed: true, ...over });

describe("daysRunning", () => {
  it("counts whole days from a stored date", () => {
    expect(daysRunning("2026-09-01", NOW)).toBe(1);
    expect(daysRunning("2025-09-02", NOW)).toBe(365);
  });

  // The column is a date, but a legacy payload can still carry a timestamp.
  it("takes the day off a full timestamp", () => {
    expect(daysRunning("2026-09-01T07:00:00.000Z", NOW)).toBe(1);
  });

  it("returns null rather than NaN for an unusable date", () => {
    expect(daysRunning("not a date", NOW)).toBeNull();
    expect(daysRunning(null, NOW)).toBeNull();
  });

  // A start date in the future is a provider glitch, not a negative bar.
  it("never goes below zero", () => {
    expect(daysRunning("2027-01-01", NOW)).toBe(0);
  });
});

describe("axisSpan", () => {
  /**
   * ⚠️ A FIXED CEILING SQUASHES A YOUNG CATEGORY AND CLIPS AN OLD ONE. The axis
   * has to end just past the oldest ad in THIS set.
   */
  it("ends past the longest ad, rounded to a whole month", () => {
    expect(axisSpan(400)).toBe(450);
    expect(axisSpan(486)).toBe(540);
  });

  /**
   * Asserted as the property rather than the number: what matters is where the
   * proven rule LANDS, not what the floor happens to round to.
   */
  it("keeps the 90-day rule clear of the right edge on a young category", () => {
    for (const longest of [0, 5, 10, 60, 89]) {
      const span = axisSpan(longest);
      expect(span).toBeGreaterThanOrEqual(120);
      expect(90 / span, `90d sits too far right at span ${span}`).toBeLessThanOrEqual(0.7);
    }
  });
});

describe("axisMarks", () => {
  it("thins the gridlines as the span grows", () => {
    expect(axisMarks(180).map((m) => m.days)).toEqual([30, 60, 90, 120, 150, 180]);
    expect(axisMarks(360).map((m) => m.days)).toEqual([90, 180, 270, 360]);
    expect(axisMarks(720).map((m) => m.days)).toEqual([180, 360, 540, 720]);
  });

  it("names a year as a year", () => {
    expect(axisMarks(720).find((m) => m.days === 360).label).toBe("12mo");
    expect(axisMarks(730).find((m) => m.days === 730)).toBeUndefined();
  });
});

describe("slateRows", () => {
  const brand = (over = {}) => ({
    page_id: "p1",
    page_name: "Jumptastic",
    link_domain: "jumptastic.com",
    found_by_term: "Atlanta bounce house rentals",
    stats: { live: 8 },
    timeline: [at("2025-05-04"), at("2026-03-19"), at("2026-08-30")],
    ...over,
  });

  it("orders a rival's bars longest-running first", () => {
    const { rows } = slateRows([brand()], { now: NOW });
    expect(rows[0].bars.map((b) => b.days)).toEqual([486, 167, 3]);
  });

  it("marks only the bars past ninety days as proven", () => {
    const { rows } = slateRows([brand()], { now: NOW });
    expect(rows[0].bars.map((b) => b.proven)).toEqual([true, true, false]);
  });

  it("puts the term that found them in the subline, not a count", () => {
    const { rows } = slateRows([brand()], { now: NOW });
    expect(rows[0].sub).toBe('jumptastic.com  ·  found by "Atlanta bounce house rentals"');
    expect(rows[0].sub).not.toMatch(/live|proven/);
  });

  it("labels a bar with its angle when the ad was tagged", () => {
    const { rows } = slateRows(
      [brand({ timeline: [at("2025-05-04", { angle: "Social proof" }), at("2026-01-01")] })],
      { now: NOW },
    );
    expect(rows[0].bars[0].label).toBe("Ad 1 · Social proof");
    expect(rows[0].bars[1].label).toBe("Ad 2");
  });

  /**
   * ⚠️ THE HEIGHT BUDGET. Storing the whole library means a rival can carry
   * thirty ads; five rivals of thirty at a readable bar height is a four
   * thousand pixel chart. Five labelled bars, the rest as marks.
   */
  it("caps labelled bars and turns the rest of the library into ticks", () => {
    const timeline = Array.from({ length: 30 }, (_, i) => at(
      `2026-0${(i % 8) + 1}-01`, { displayed: i < 5 },
    ));
    const { rows } = slateRows([brand({ timeline })], { now: NOW });
    expect(rows[0].bars).toHaveLength(5);
    expect(rows[0].ticks).toHaveLength(25);
  });

  it("scales the axis to the oldest ad across every rival", () => {
    const { span } = slateRows([
      brand({ timeline: [at("2026-08-01")] }),
      brand({ page_id: "p2", timeline: [at("2025-05-04")] }),
    ], { now: NOW });
    expect(span).toBe(540);
  });

  it("drops a rival with nothing datable rather than drawing an empty row", () => {
    const { rows } = slateRows([brand({ timeline: [at("nope")] })], { now: NOW });
    expect(rows).toEqual([]);
  });

  it("survives a brand stored before timelines existed", () => {
    const { rows } = slateRows([{ page_name: "Old", ad_count: 4 }], { now: NOW });
    expect(rows).toEqual([]);
  });

  /**
   * ⚠️ THE CHART CAPTIONS A ZONE, SO IT HAS TO KNOW WHETHER THE ZONE IS EMPTY. A
   * live run drew five identical 72-day bars under "90 DAYS · PROVEN FROM HERE
   * RIGHT", with forty per cent of the chart shaded for a region no ad reached.
   */
  describe("how many ads cross the rule", () => {
    it("counts bars and ticks alike", () => {
      const { proven } = slateRows([brand()], { now: NOW });
      expect(proven).toBe(2);
    });

    it("is zero when the whole set is younger than the rule", () => {
      const young = brand({ timeline: [at("2026-08-01"), at("2026-07-20"), at("2026-06-25")] });
      expect(slateRows([young], { now: NOW }).proven).toBe(0);
    });

    it("counts an unshown library ad that outlasted every shown one", () => {
      const b = brand({
        timeline: [at("2026-08-30"), at("2025-01-01", { displayed: false })],
      });
      expect(slateRows([b], { now: NOW }).proven).toBe(1);
    });
  });
});

/**
 * ⚠️ `timeline` IS ADDED WHEN A STORED RUN IS RECOMPOSED FROM ROWS. The visitor
 * at /start sees the engine's output directly, which carries only the displayed
 * ads — and an empty chart on the surface whose job is proving Blot did the work
 * is the worst failure this component has.
 */
describe("the pre-signup payload, which has no timeline", () => {
  it("draws the same chart from the displayed ads", () => {
    const { rows } = slateRows([{
      page_id: "p1",
      page_name: "Jumptastic",
      link_domain: "jumptastic.com",
      ads: [
        { ad_delivery_start_time: "2025-05-04", media_type: "image", angle: "Entertainment" },
        { ad_delivery_start_time: "2026-08-30", media_type: "video", angle: null },
      ],
    }], { now: NOW });

    expect(rows[0].bars.map((b) => b.days)).toEqual([486, 3]);
    expect(rows[0].bars[0].label).toBe("Ad 1 · Entertainment");
    // Nothing is known to be unshown, so there is no tick strip to draw.
    expect(rows[0].ticks).toEqual([]);
  });

  it("prefers the stored timeline when both are present", () => {
    const { rows } = slateRows([{
      page_id: "p1",
      page_name: "J",
      ads: [{ ad_delivery_start_time: "2020-01-01", media_type: "image" }],
      timeline: [at("2026-08-30"), at("2026-01-01", { displayed: false })],
    }], { now: NOW });
    expect(rows[0].bars.map((b) => b.days)).toEqual([3]);
    expect(rows[0].ticks).toHaveLength(1);
  });
});
