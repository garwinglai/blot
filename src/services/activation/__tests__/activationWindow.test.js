/**
 * The timing rule is what stops this being spam. An hourly cron asking "is it past
 * 8:30 for them" would fire on every tick until midnight, so the window has to be
 * true for exactly one hourly tick per day — in every offset, including the ones on
 * the half hour.
 */
import { describe, it, expect } from "vitest";
import { inMorningWindow, signedUpBeforeThisMorning, isMorningAfterSignup } from "../activationWindow";

const at = (iso) => new Date(iso);

/** Every hourly tick of one UTC day, the way the cron would actually arrive. */
function hourlyTicks(dayIso) {
  return Array.from({ length: 24 }, (_, h) => at(`${dayIso}T${String(h).padStart(2, "0")}:00:00Z`));
}

describe("inMorningWindow", () => {
  it("opens at 8:30 local and closes before 9:30", () => {
    const LA = "America/Los_Angeles"; // UTC-7 in September
    expect(inMorningWindow(at("2026-09-22T15:29:00Z"), LA)).toBe(false); // 08:29
    expect(inMorningWindow(at("2026-09-22T15:30:00Z"), LA)).toBe(true); //  08:30
    expect(inMorningWindow(at("2026-09-22T16:29:00Z"), LA)).toBe(true); //  09:29
    expect(inMorningWindow(at("2026-09-22T16:30:00Z"), LA)).toBe(false); // 09:30
  });

  it("is true for exactly ONE hourly tick a day, in a whole-hour zone", () => {
    // ⚠️ The property the whole design rests on. Two hits means two emails.
    const hits = hourlyTicks("2026-09-22").filter((t) => inMorningWindow(t, "America/Los_Angeles"));
    expect(hits).toHaveLength(1);
  });

  it("is true for exactly one tick in a HALF-HOUR zone too", () => {
    // Kolkata is UTC+5:30, so an hourly cron lands at :30 past their hour and 8:30
    // itself is the hit. A window keyed on the hour alone would miss them entirely.
    const hits = hourlyTicks("2026-09-22").filter((t) => inMorningWindow(t, "Asia/Kolkata"));
    expect(hits).toHaveLength(1);
  });

  it("is true for exactly one tick in a 45-minute zone", () => {
    // Kathmandu is UTC+5:45. The window still catches it once.
    const hits = hourlyTicks("2026-09-22").filter((t) => inMorningWindow(t, "Asia/Kathmandu"));
    expect(hits).toHaveLength(1);
  });

  it("holds on the day the clocks go forward", () => {
    // ⚠️ Spring forward skips 02:00-03:00, not the morning, so the window must still
    // happen exactly once. A zone maths bug here silently doubles or drops a send.
    const hits = hourlyTicks("2027-03-14").filter((t) => inMorningWindow(t, "America/Los_Angeles"));
    expect(hits).toHaveLength(1);
  });

  it("refuses an unknown zone rather than guessing UTC", () => {
    // Falling back to UTC would email someone in the middle of their night.
    expect(inMorningWindow(at("2026-09-22T08:45:00Z"), "Mars/Olympus")).toBe(false);
    expect(inMorningWindow(at("2026-09-22T08:45:00Z"), null)).toBe(false);
  });
});

describe("signedUpBeforeThisMorning", () => {
  const LA = "America/Los_Angeles";
  const now = at("2026-09-22T15:45:00Z"); // 08:45 in LA, inside the window

  it("accepts an account created yesterday", () => {
    expect(signedUpBeforeThisMorning(at("2026-09-21T20:00:00Z"), now, LA)).toBe(true);
  });

  it("refuses an account created the same local morning", () => {
    // ⚠️ Signing up at 7am and being emailed at 8:30 reads as Blot lying in wait.
    // It is the morning AFTER, always.
    expect(signedUpBeforeThisMorning(at("2026-09-22T14:00:00Z"), now, LA)).toBe(false);
  });

  it("refuses an account created later the same local day", () => {
    expect(signedUpBeforeThisMorning(at("2026-09-22T23:00:00Z"), now, LA)).toBe(false);
  });

  it("counts the local day, not the UTC one", () => {
    // 2026-09-22T05:00Z is the 22nd in UTC but still the 21st in LA (22:00), so this
    // account IS from yesterday from the owner's point of view.
    expect(signedUpBeforeThisMorning(at("2026-09-22T05:00:00Z"), now, LA)).toBe(true);
  });

  it("refuses a missing or unparseable date", () => {
    expect(signedUpBeforeThisMorning(null, now, LA)).toBe(false);
    expect(signedUpBeforeThisMorning("not a date", now, LA)).toBe(false);
  });
});

describe("isMorningAfterSignup", () => {
  const LA = "America/Los_Angeles";

  it("fires once, on the first morning after signup", () => {
    const signup = at("2026-09-21T18:00:00Z");
    const hits = hourlyTicks("2026-09-22").filter((t) => isMorningAfterSignup(signup, t, LA));
    expect(hits).toHaveLength(1);
    expect(hits[0].toISOString()).toBe("2026-09-22T16:00:00.000Z"); // 09:00 in LA
  });

  it("does not fire on the signup day itself", () => {
    const signup = at("2026-09-22T13:00:00Z"); // 06:00 LA, before that morning's window
    const hits = hourlyTicks("2026-09-22").filter((t) => isMorningAfterSignup(signup, t, LA));
    expect(hits).toEqual([]);
  });

  it("keeps firing on later mornings, so a missed day is not a lost owner", () => {
    // Nothing remembers a skipped run. Eligibility elsewhere is what stops it twice.
    const signup = at("2026-09-21T18:00:00Z");
    for (const day of ["2026-09-23", "2026-09-24", "2026-09-30"]) {
      expect(hourlyTicks(day).filter((t) => isMorningAfterSignup(signup, t, LA))).toHaveLength(1);
    }
  });
});
