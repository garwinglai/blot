import { describe, it, expect, afterEach } from "vitest";
import {
  describeEnrollment,
  challengeTermEnd,
  challengeLaunchDeadline,
  isForceEnrolled,
} from "../challengeEnrollment";
import { summarizeChallengeProgress, barPct } from "../challengeProgress";
import { RUN_DAYS_TARGET, challengeSpendFloor } from "../challengeEligibility";

const DAY = 86400000;
const SIGNED_UP = "2026-09-01T00:00:00.000Z";
const signupMs = new Date(SIGNED_UP).getTime();
const iso = (ms) => new Date(ms).toISOString();

const SUBSCRIBED = signupMs + DAY; // day 2 of a 3-day window
const LAUNCHED = SUBSCRIBED + 5 * DAY;

const joined = (overrides = {}) => ({
  interval: "semiannual",
  subscriptionStartedAt: iso(SUBSCRIBED),
  firstCampaignAt: iso(LAUNCHED),
  accountCreatedAt: SIGNED_UP,
  ...overrides,
});

describe("describeEnrollment", () => {
  it("enrolls a bi-annual subscriber who signed up inside their window", () => {
    const e = describeEnrollment(joined(), LAUNCHED + DAY);
    expect(e.enrolled).toBe(true);
    expect(e.pending).toBe(false);
  });

  it("starts the term at the first campaign, not at the subscription", () => {
    // The whole point of the three-month version: a term counted from checkout
    // would burn its first weeks while the user was still connecting Meta.
    const e = describeEnrollment(joined(), LAUNCHED + DAY);
    expect(e.startedAt).toBe(iso(LAUNCHED));
    expect(e.endsAt).toBe(challengeTermEnd(iso(LAUNCHED)));
    expect(e.endsAt).not.toBe(challengeTermEnd(iso(SUBSCRIBED)));
  });

  it("reports a subscriber with no live campaign as pending, with a deadline", () => {
    const e = describeEnrollment(joined({ firstCampaignAt: null }), SUBSCRIBED + DAY);
    expect(e.pending).toBe(true);
    expect(e.enrolled).toBe(false);
    expect(e.endsAt).toBe(null);
    expect(e.launchBy).toBe(challengeLaunchDeadline(iso(SUBSCRIBED)));
  });

  it("drops someone who never launched once the 30 days are up", () => {
    const e = describeEnrollment(joined({ firstCampaignAt: null }), SUBSCRIBED + 31 * DAY);
    expect(e.pending).toBe(false);
    expect(e.enrolled).toBe(false);
  });

  it("does not start a term for a campaign launched after the deadline", () => {
    // A term opening on day 31 would close after the six months they prepaid,
    // leaving a refund claim against money we no longer hold.
    const late = joined({ firstCampaignAt: iso(SUBSCRIBED + 31 * DAY) });
    expect(describeEnrollment(late, SUBSCRIBED + 32 * DAY).enrolled).toBe(false);
    // Day 30 exactly is still in.
    const onTime = joined({ firstCampaignAt: iso(SUBSCRIBED + 30 * DAY) });
    expect(describeEnrollment(onTime, SUBSCRIBED + 31 * DAY).enrolled).toBe(true);
  });

  it("counts the term as three months from the first campaign", () => {
    expect(challengeTermEnd("2026-09-01T00:00:00.000Z")).toBe("2026-12-01T00:00:00.000Z");
    expect(challengeTermEnd("2026-09-15T09:30:00.000Z")).toBe("2026-12-15T09:30:00.000Z");
  });

  it("clamps to the end of a short month instead of overflowing into the next", () => {
    // Three months from Nov 30 is the end of February. Date's own month math
    // rolls "Feb 30" forward to Mar 2, which would move a refund deadline.
    expect(challengeTermEnd("2026-11-30T00:00:00.000Z")).toBe("2027-02-28T00:00:00.000Z");
    // And it has to find the 29th in a leap year.
    expect(challengeTermEnd("2027-11-30T00:00:00.000Z")).toBe("2028-02-29T00:00:00.000Z");
  });

  it("computes in UTC, so a server west of UTC doesn't shift the date", () => {
    // Local-time month math slides across a day boundary and a DST change.
    expect(challengeTermEnd("2026-11-01T00:30:00.000Z")).toBe("2027-02-01T00:30:00.000Z");
  });

  it("does not enroll monthly subscribers", () => {
    const e = describeEnrollment(joined({ interval: "monthly" }), LAUNCHED + DAY);
    expect(e.enrolled).toBe(false);
    expect(e.pending).toBe(false);
  });

  it("does not re-enroll someone who subscribes after their window closed", () => {
    // The lapsed-subscriber case: they come back months later and start a new
    // bi-annual subscription. The offer was over long before.
    const late = joined({
      subscriptionStartedAt: iso(signupMs + 200 * DAY),
      firstCampaignAt: iso(signupMs + 205 * DAY),
    });
    expect(describeEnrollment(late, signupMs + 206 * DAY).enrolled).toBe(false);
  });

  it("counts down, and stops at zero when the term is over", () => {
    const end = new Date(challengeTermEnd(iso(LAUNCHED))).getTime();
    expect(describeEnrollment(joined(), end - 10 * DAY).daysLeft).toBe(10);
    const after = describeEnrollment(joined(), end + DAY);
    expect(after.enrolled).toBe(false);
    expect(after.daysLeft).toBe(0);
  });

  // The regression that made admin's "Refund owed" unreachable: a closed term
  // reported identically to never having had one, so every row that could owe
  // money disappeared on the day it started owing it.
  it("marks a finished term ended, not gone, and keeps its dates", () => {
    const end = new Date(challengeTermEnd(iso(LAUNCHED))).getTime();
    const after = describeEnrollment(joined(), end + DAY);
    expect(after.ended).toBe(true);
    expect(after.pending).toBe(false);
    expect(after.startedAt).toBe(iso(LAUNCHED));
    expect(after.endsAt).toBe(challengeTermEnd(iso(LAUNCHED)));
  });

  it("does not mark someone ended who was never in it", () => {
    // "Ended" has to mean a term that ran and closed. A monthly subscriber and a
    // never-launched account must stay plain not-enrolled, or the claim prompt
    // fires at people with nothing to claim.
    expect(describeEnrollment(joined({ interval: "monthly" }), signupMs).ended).toBe(false);
    const never = describeEnrollment(joined({ firstCampaignAt: null }), SUBSCRIBED + 31 * DAY);
    expect(never.ended).toBe(false);
    expect(never.enrolled).toBe(false);
  });

  it("flips ended exactly at the boundary, never both enrolled and ended", () => {
    const end = new Date(challengeTermEnd(iso(LAUNCHED))).getTime();
    const justBefore = describeEnrollment(joined(), end - 1);
    expect([justBefore.enrolled, justBefore.ended]).toEqual([true, false]);
    const atEnd = describeEnrollment(joined(), end);
    expect([atEnd.enrolled, atEnd.ended]).toEqual([false, true]);
  });
});

describe("forced enrollment", () => {
  const ORIGINAL = process.env.CHALLENGE_FORCE_ENROLL;
  afterEach(() => {
    if (ORIGINAL === undefined) delete process.env.CHALLENGE_FORCE_ENROLL;
    else process.env.CHALLENGE_FORCE_ENROLL = ORIGINAL;
  });

  it("matches only the listed ids, trimming the spaces around them", () => {
    process.env.CHALLENGE_FORCE_ENROLL = "user-a, user-b";
    expect(isForceEnrolled("user-a")).toBe(true);
    expect(isForceEnrolled("user-b")).toBe(true);
    expect(isForceEnrolled("user-c")).toBe(false);
  });

  it("is off when the env var is unset, empty, or the id is missing", () => {
    delete process.env.CHALLENGE_FORCE_ENROLL;
    expect(isForceEnrolled("user-a")).toBe(false);
    // An empty var must not become an empty-string entry that matches a null id.
    process.env.CHALLENGE_FORCE_ENROLL = "";
    expect(isForceEnrolled("")).toBe(false);
    expect(isForceEnrolled(null)).toBe(false);
    process.env.CHALLENGE_FORCE_ENROLL = "user-a";
    expect(isForceEnrolled(undefined)).toBe(false);
  });

  it("enrolls a monthly subscriber who would otherwise fail the interval gate", () => {
    const e = describeEnrollment(joined({ interval: "monthly", force: true }), LAUNCHED + DAY);
    expect(e.enrolled).toBe(true);
    // The term is still the REAL three months from the first campaign.
    expect(e.endsAt).toBe(challengeTermEnd(iso(LAUNCHED)));
  });

  it("enrolls someone whose window closed long ago", () => {
    const late = joined({ subscriptionStartedAt: iso(signupMs + 200 * DAY), force: true });
    expect(describeEnrollment(late, LAUNCHED + DAY).enrolled).toBe(true);
  });

  it("ignores the launch deadline, so a dogfood account can start whenever", () => {
    const late = joined({ firstCampaignAt: iso(SUBSCRIBED + 90 * DAY), force: true });
    expect(describeEnrollment(late, SUBSCRIBED + 91 * DAY).enrolled).toBe(true);
  });

  it("falls back to the subscription when no campaign has launched", () => {
    const e = describeEnrollment(joined({ firstCampaignAt: null, force: true }), SUBSCRIBED + DAY);
    expect(e.enrolled).toBe(true);
    expect(e.startedAt).toBe(iso(SUBSCRIBED));
  });

  it("falls back to signup when the account has no subscription at all", () => {
    const e = describeEnrollment(
      {
        subscriptionStartedAt: null,
        firstCampaignAt: null,
        accountCreatedAt: SIGNED_UP,
        force: true,
      },
      signupMs + DAY,
    );
    expect(e.enrolled).toBe(true);
    expect(e.startedAt).toBe(SIGNED_UP);
    expect(e.endsAt).toBe(challengeTermEnd(SIGNED_UP));
  });

  it("still expires — forcing enrollment does not stop the clock", () => {
    const end = new Date(challengeTermEnd(iso(LAUNCHED))).getTime();
    expect(describeEnrollment(joined({ force: true }), end + DAY).enrolled).toBe(false);
  });

  it("changes nothing for an account that is not forced", () => {
    // The whole switch has to be inert by default, or it stops being a switch.
    expect(describeEnrollment(joined({ interval: "monthly" }), signupMs).enrolled).toBe(false);
    expect(describeEnrollment({ force: false }, signupMs).enrolled).toBe(false);
  });
});

describe("challengeSpendFloor", () => {
  it("rounds the multiple up to a clean hundred", () => {
    // The published terms quote these, so an odd number here becomes an odd
    // number in a refund promise. The modal divides them by the term to get the
    // monthly figure it prints, which is why they have to stay clean thirds.
    expect(challengeSpendFloor(299)).toBe(3000); // 10x = 2990, $1,000 a month
    expect(challengeSpendFloor(599)).toBe(6000); // 10x = 5990, $2,000 a month
  });

  it("never rounds below the multiple it claims", () => {
    expect(challengeSpendFloor(100)).toBe(1000);
    expect(challengeSpendFloor(101)).toBe(1100);
  });

  it("is zero when there is no subscription to multiply", () => {
    expect(challengeSpendFloor(0)).toBe(0);
    expect(challengeSpendFloor(null)).toBe(0);
    expect(challengeSpendFloor(undefined)).toBe(0);
  });
});

describe("summarizeChallengeProgress", () => {
  const base = {
    campaignsBuilt: 2,
    activeDays: RUN_DAYS_TARGET,
    // The floor for a $299 plan, exactly. A fixture that only just clears it is
    // what catches the floor moving without the tracker moving with it.
    spendUsd: 3000,
    madeBackUsd: 0,
    subscriptionUsd: 299,
  };

  it("ticks every rule once all three are cleared", () => {
    const { rules, rulesMet } = summarizeChallengeProgress(base);
    expect(rules).toHaveLength(3);
    expect(rules.every((r) => r.done)).toBe(true);
    expect(rulesMet).toBe(3);
  });

  it("sets the spend floor at the multiple and the results target at the subscription", () => {
    const { rules, result } = summarizeChallengeProgress(base);
    // Rounded, and the SAME number the published terms quote.
    expect(rules.find((r) => r.key === "spend").target).toBe(3000);
    // Results is measured against what they PAID, not the spend floor — making
    // back the subscription is the whole question.
    expect(result.target).toBe(299);
  });

  it("keeps results out of the rule count", () => {
    // Making the money back means no refund is owed. Counted as a rule it would
    // read as progress toward earning one, which is backwards.
    const wonIt = summarizeChallengeProgress({ ...base, madeBackUsd: 5000 });
    expect(wonIt.result.done).toBe(true);
    expect(wonIt.rulesMet).toBe(3);
    expect(wonIt.rules.some((r) => r.key === "result")).toBe(false);
  });

  it("does not count a rule met just because another one overshot", () => {
    const lopsided = summarizeChallengeProgress({ ...base, activeDays: 0, spendUsd: 9000 });
    expect(lopsided.rulesMet).toBe(2);
    expect(lopsided.rules.find((r) => r.key === "run").done).toBe(false);
  });

  it("keeps an overachiever's bar inside the track", () => {
    expect(barPct(500, 120)).toBe(100);
    expect(barPct(60, 120)).toBe(50);
    expect(barPct(5, 0)).toBe(0);
  });
});
