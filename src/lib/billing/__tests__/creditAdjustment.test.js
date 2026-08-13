/**
 * The arithmetic behind the admin credits modal.
 *
 * Every bug this guards against has the same shape: the admin is told one number
 * and a different number moves. So the assertions pair the PREVIEW (`applied`,
 * `newTotal`) with the thing that gets POSTed (`signed`) — checking either alone
 * would miss exactly the failure worth catching.
 */

import { describe, it, expect } from "vitest";
import { previewAdjustment, readSignedInput } from "../creditAdjustment";

const preview = (amount, mode, purchased) => previewAdjustment({ amount, mode, purchased });

describe("previewAdjustment — adding", () => {
  it("adds to the purchased balance", () => {
    expect(preview("3000", "add", 5000)).toMatchObject({
      applied: 3000, signed: 3000, newTotal: 8000, valid: true, clamped: false,
    });
  });

  it("adds onto a zero balance", () => {
    expect(preview("1000", "add", 0)).toMatchObject({ signed: 1000, newTotal: 1000, valid: true });
  });
});

describe("previewAdjustment — removing", () => {
  it("subtracts and posts a negative", () => {
    expect(preview("2000", "remove", 5000)).toMatchObject({
      applied: 2000, signed: -2000, newTotal: 3000, valid: true, clamped: false,
    });
  });

  // The one that matters: preview and payload must BOTH be the clamped figure.
  // If they drift, the admin reads "removes 9,000" and 5,000 moves.
  it("clamps to what they hold, in the preview AND the payload", () => {
    expect(preview("9000", "remove", 5000)).toMatchObject({
      applied: 5000, signed: -5000, newTotal: 0, valid: true, clamped: true,
    });
  });

  it("removing exactly the balance is not a clamp", () => {
    expect(preview("5000", "remove", 5000)).toMatchObject({
      applied: 5000, newTotal: 0, clamped: false,
    });
  });

  it("never drives a balance negative", () => {
    for (const n of ["1", "5000", "99999"]) {
      expect(preview(n, "remove", 5000).newTotal).toBeGreaterThanOrEqual(0);
    }
  });

  it("is not submittable against a zero balance, and says why", () => {
    expect(preview("1000", "remove", 0)).toMatchObject({
      applied: 0, valid: false, empty: true, newTotal: 0,
    });
  });

  it("reports empty rather than clamped when there is nothing held", () => {
    const p = preview("1000", "remove", 0);
    expect(p.empty).toBe(true);
    expect(p.clamped).toBe(false);
  });
});

describe("previewAdjustment — junk input", () => {
  it.each(["", "   ", "abc", "0", "1.5", "-0"])("rejects %o", (v) => {
    expect(preview(v, "add", 5000).valid).toBe(false);
    expect(preview(v, "remove", 5000).valid).toBe(false);
  });

  it("leaves the balance untouched when nothing is entered", () => {
    expect(preview("", "remove", 5000).newTotal).toBe(5000);
  });
});

describe("readSignedInput", () => {
  // Typing a minus was the only way to remove before the toggle existed.
  it("routes a typed minus to remove and strips the sign", () => {
    expect(readSignedInput("-500", "add")).toEqual({ mode: "remove", amount: "500" });
  });

  it("leaves an unsigned value on the current mode", () => {
    expect(readSignedInput("500", "add")).toEqual({ mode: "add", amount: "500" });
    expect(readSignedInput("500", "remove")).toEqual({ mode: "remove", amount: "500" });
  });

  it("a typed minus and the toggle agree, so the two can never contradict", () => {
    const { mode, amount } = readSignedInput("-2000", "add");
    expect(previewAdjustment({ amount, mode, purchased: 5000 }).signed).toBe(-2000);
  });
});
