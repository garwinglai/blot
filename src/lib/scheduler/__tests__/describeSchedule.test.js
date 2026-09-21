/**
 * The words the owner reads back before committing to a schedule, and again in the
 * email. They are the only check that four dropdowns combined into what was meant,
 * so they are worth pinning.
 */
import { describe, it, expect } from "vitest";
import { describeSchedule, zoneLabel, formatTime, ordinal } from "../describeSchedule";

const at7 = { hour: 7, minute: 0, timezone: "America/Los_Angeles" };

describe("describeSchedule", () => {
  it("says it in plain words for each cadence", () => {
    expect(describeSchedule({ ...at7, cadence: "daily" })).toBe("Every day at 7:00 AM");
    expect(describeSchedule({ ...at7, cadence: "weekly", weekday: 2 })).toBe("Every Tuesday at 7:00 AM");
    expect(describeSchedule({ ...at7, cadence: "monthly", day_of_month: 1 }))
      .toBe("The 1st of each month at 7:00 AM");
  });

  it("names the city, never the abbreviation", () => {
    // The whole reason this changed: the first question "PDT" got was "what's PDT?".
    const said = describeSchedule({ ...at7, cadence: "daily" }, { withZone: true });
    expect(said).toBe("Every day at 7:00 AM, Los Angeles time");
    expect(said).not.toMatch(/PDT|PST/);
  });

  it("leaves the zone out unless asked", () => {
    expect(describeSchedule({ ...at7, cadence: "daily" })).not.toMatch(/Los Angeles/);
  });

  it("survives a half-built schedule from the form", () => {
    // The modal renders this on every keystroke, including before a cadence's own
    // day has been picked, so it must never throw mid-typing.
    expect(describeSchedule({ ...at7, cadence: "weekly" })).toBe("Every week at 7:00 AM");
    expect(describeSchedule({ ...at7, cadence: "monthly" })).toBe("Monthly at 7:00 AM");
    expect(describeSchedule(null)).toBe("");
    expect(describeSchedule({})).toBe("");
  });
});

describe("zoneLabel", () => {
  it("reads the city out of the IANA id", () => {
    expect(zoneLabel("America/Los_Angeles")).toBe("Los Angeles");
    expect(zoneLabel("Europe/London")).toBe("London");
    expect(zoneLabel("Asia/Tokyo")).toBe("Tokyo");
  });

  it("handles a three-part zone", () => {
    expect(zoneLabel("America/Argentina/Buenos_Aires")).toBe("Buenos Aires");
  });

  it("passes through a zone that is already how a person would say it", () => {
    expect(zoneLabel("UTC")).toBe("UTC");
    expect(zoneLabel("")).toBe("");
    expect(zoneLabel(null)).toBe("");
  });
});

describe("formatTime", () => {
  it("reads midnight and noon as 12, never 0", () => {
    expect(formatTime(0, 0)).toBe("12:00 AM");
    expect(formatTime(12, 0)).toBe("12:00 PM");
    expect(formatTime(12, 30)).toBe("12:30 PM");
  });

  it("pads the half hour", () => {
    expect(formatTime(7, 0)).toBe("7:00 AM");
    expect(formatTime(19, 30)).toBe("7:30 PM");
  });
});

describe("ordinal", () => {
  it("handles the suffixes people notice when they're wrong", () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 28].map(ordinal))
      .toEqual(["1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "21st", "22nd", "23rd", "28th"]);
  });
});
