import { describe, it, expect } from "vitest";
import { activationSubject, activationNotification } from "../activationCopy";

const sub = (signal, currency) => activationSubject({ campaignName: "Glow Serum", signal, currency });

describe("activationSubject", () => {
  it("leads with cost per result once there are enough results to price one", () => {
    expect(sub({ spend_cents: 188000, results: 40, cpa_cents: 4700, result_label: "Purchase" }))
      .toBe("Glow Serum is paying $47 per purchase");
  });

  it("refuses to call a rate off too few results", () => {
    // ⚠️ A real row had ONE lead at $345. "Paying $345 per lead" claims a price the
    // next two conversions could halve, so below RESULTS_TO_PRICE_ONE it reports the
    // volume instead — just as true and arguably harder to read.
    expect(sub({ spend_cents: 34547, results: 1, cpa_cents: 34547, result_label: "Lead" }))
      .toBe("Glow Serum: 1 lead from $345");
    expect(sub({ spend_cents: 18800, results: 4, cpa_cents: 4700, result_label: "Purchase" }))
      .toBe("Glow Serum: 4 purchases from $188");
  });

  it("shortens Blot own naming convention, which reads as a log line in an inbox", () => {
    // Found by rendering every real signal in the database, not by fixtures.
    expect(activationSubject({
      campaignName: "Blot | Leads | Prospecting | 2026-08",
      signal: { spend_cents: 34547, results: 0, result_label: "Lead" },
    })).toBe("Blot · Leads has spent $345 with no leads yet");
  });

  it("uses the objective's own word for a result", () => {
    // ⚠️ A leads campaign judged on "per purchase" is measuring an event it never
    // bought. The label comes from the objective profile for exactly this reason.
    expect(sub({ spend_cents: 9000, results: 12, cpa_cents: 750, result_label: "Lead" }))
      .toBe("Glow Serum is paying $8 per lead");
  });

  it("says the unflattering number rather than softening it", () => {
    // Owner's call and the right one: a campaign spending with nothing to show is the
    // most useful thing we could tell them, and "your report is ready" wastes the email.
    expect(sub({ spend_cents: 18000, results: 0, result_label: "Purchase" }))
      .toBe("Glow Serum has spent $180 with no purchases yet");
  });

  it("reports volume when there is no cost per result to give", () => {
    expect(sub({ spend_cents: 18000, results: 3, cpa_cents: null, result_label: "Lead" }))
      .toBe("Glow Serum: 3 leads from $180");
  });

  it("keeps the noun singular for a single result", () => {
    expect(sub({ spend_cents: 18000, results: 1, cpa_cents: null, result_label: "Purchase" }))
      .toBe("Glow Serum: 1 purchase from $180");
  });

  it("falls back to spend alone when results cannot be counted", () => {
    expect(sub({ spend_cents: 4000, results: null, cpa_cents: null, result_label: "Purchase" }))
      .toBe("Glow Serum has spent $40 so far");
  });

  it("formats in the ad account's currency, not dollars", () => {
    // ⚠️ Printing a German advertiser's spend with a dollar sign is the detail that
    // decides whether they believe the rest of the email.
    expect(sub({ spend_cents: 18000, results: 0, result_label: "Purchase" }, "EUR"))
      .toBe("Glow Serum has spent €180 with no purchases yet");
  });

  it("does not double up a plural that is already plural", () => {
    expect(sub({ spend_cents: 1000, results: 0, result_label: "Results" }))
      .toBe("Glow Serum has spent $10 with no results yet");
  });

  it("survives a campaign with no name and a signal with nothing in it", () => {
    expect(activationSubject({ campaignName: null, signal: {} })).toBe("We took a look at Your campaign");
    expect(activationSubject({})).toBe("We took a look at Your campaign");
  });

  it("treats a zero cost per result as no cost per result", () => {
    // 0 is not a price, it is a missing one, and "$0 per purchase" reads as a bug.
    expect(sub({ spend_cents: 5000, results: 2, cpa_cents: 0, result_label: "Purchase" }))
      .toBe("Glow Serum: 2 purchases from $50");
  });
});

describe("activationNotification", () => {
  it("titles for someone already inside, and puts the number in the body", () => {
    // They are one click from the report, so the headline does not have to earn an
    // open the way a subject line does.
    const n = activationNotification({
      campaignName: "Glow Serum",
      signal: { spend_cents: 188000, results: 40, cpa_cents: 4700, result_label: "Purchase" },
    });
    expect(n.title).toBe("We ran an analysis on one of your campaigns");
    expect(n.body).toBe("Glow Serum is paying $47 per purchase");
  });
});
