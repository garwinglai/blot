import { describe, it, expect } from "vitest";
import { validateScheduleInput } from "../scheduleInput";

const base = {
  name: "Morning check",
  campaign_entity_id: "11111111-1111-1111-1111-111111111111",
  cadence: "daily",
  hour: 7,
  minute: 0,
  timezone: "America/Los_Angeles",
};

describe("validateScheduleInput — creating", () => {
  it("accepts a daily schedule and nulls the day fields", () => {
    const res = validateScheduleInput(base);
    expect(res.ok).toBe(true);
    expect(res.value).toMatchObject({ cadence: "daily", weekday: null, day_of_month: null });
  });

  it("requires a weekday for weekly and a day for monthly", () => {
    expect(validateScheduleInput({ ...base, cadence: "weekly" }).error).toMatch(/day of the week/);
    expect(validateScheduleInput({ ...base, cadence: "monthly" }).error).toMatch(/day from 1 to 28/);
    expect(validateScheduleInput({ ...base, cadence: "weekly", weekday: 2 }).value.weekday).toBe(2);
    expect(validateScheduleInput({ ...base, cadence: "monthly", day_of_month: 15 }).value.day_of_month).toBe(15);
  });

  it("refuses a day of month that doesn't exist every month", () => {
    // 29/30/31 would silently skip February, which is a report someone believes
    // they scheduled and never receives.
    for (const day of [29, 30, 31, 0, -1]) {
      expect(validateScheduleInput({ ...base, cadence: "monthly", day_of_month: day }).ok).toBe(false);
    }
  });

  it("refuses a timezone the runtime doesn't know", () => {
    // A bad zone sends the report at the wrong hour forever and nobody reports it
    // as a bug — they just stop trusting the time.
    expect(validateScheduleInput({ ...base, timezone: "Mars/Olympus" }).ok).toBe(false);
    expect(validateScheduleInput({ ...base, timezone: undefined }).ok).toBe(false);
  });

  it("refuses a time that isn't on the hour or the half hour", () => {
    expect(validateScheduleInput({ ...base, minute: 15 }).ok).toBe(false);
    expect(validateScheduleInput({ ...base, hour: 24 }).ok).toBe(false);
    expect(validateScheduleInput({ ...base, minute: 30 }).ok).toBe(true);
  });

  it("requires a name and a campaign", () => {
    expect(validateScheduleInput({ ...base, name: "   " }).error).toMatch(/name/);
    expect(validateScheduleInput({ ...base, name: "x".repeat(61) }).ok).toBe(false);
    expect(validateScheduleInput({ ...base, campaign_entity_id: undefined }).error).toMatch(/campaign/);
  });

  it("trims the name rather than storing the spaces", () => {
    expect(validateScheduleInput({ ...base, name: "  Morning  " }).value.name).toBe("Morning");
  });

  it("refuses a schedule with no way to hear about it", () => {
    const res = validateScheduleInput({ ...base, notify_in_app: false, notify_email: false });
    expect(res.ok).toBe(false);
    expect(res.error).toMatch(/at least one/);
  });

  it("defaults both channels on when neither is mentioned", () => {
    expect(validateScheduleInput(base).ok).toBe(true);
  });
});

describe("validateScheduleInput — editing", () => {
  it("accepts a rename on its own", () => {
    const res = validateScheduleInput({ name: "New name" }, { partial: true });
    expect(res.ok).toBe(true);
    expect(res.value).toEqual({ name: "New name" });
  });

  it("clears the stale day field when the cadence changes", () => {
    // weekly → daily must null `weekday`, or the row violates the table's shape
    // constraint and describes a schedule nobody can read back.
    const res = validateScheduleInput({ cadence: "daily" }, { partial: true });
    expect(res.value).toMatchObject({ cadence: "daily", weekday: null, day_of_month: null });
  });

  it("still enforces the day rules when the cadence is being changed", () => {
    expect(validateScheduleInput({ cadence: "weekly" }, { partial: true }).ok).toBe(false);
    expect(validateScheduleInput({ cadence: "weekly", weekday: 5 }, { partial: true }).ok).toBe(true);
  });

  it("does not invent fields that weren't sent", () => {
    const res = validateScheduleInput({ notify_email: false }, { partial: true });
    expect(res.ok).toBe(true);
    expect(res.value).toEqual({ notify_email: false });
    expect(res.value.hour).toBeUndefined();
  });
});
