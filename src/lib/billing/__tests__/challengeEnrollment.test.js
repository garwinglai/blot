import { describe, it, expect, afterEach } from "vitest";
import { describeEnrollment, challengeTermEnd, isForceEnrolled } from "../challengeEnrollment";
import { summarizeChallengeProgress, barPct } from "../challengeProgress";
import { RUN_DAYS_TARGET } from "../challengeEligibility";

const DAY = 86400000;
const SIGNED_UP = "2026-09-01T00:00:00.000Z";
const signupMs = new Date(SIGNED_UP).getTime();
const iso = (ms) => new Date(ms).toISOString();

const joined = (overrides = {}) => ({
  interval: "semiannual",
  subscriptionStartedAt: iso(signupMs + DAY), // day 2 of a 3-day window
  accountCreatedAt: SIGNED_UP,
  ...overrides,
});

describe("describeEnrollment", () => {
  it("enrolls a bi-annual subscriber who signed up inside their window", () => {
    const e = describeEnrollment(joined(), signupMs + 2 * DAY);
    expect(e.enrolled).toBe(true);
    expect(e.endsAt).toBe(challengeTermEnd(iso(signupMs + DAY)));
  });

  it("counts the term as six months from the subscription start", () => {
    expect(challengeTermEnd("2026-09-01T00:00:00.000Z")).toBe("2027-03-01T00:00:00.000Z");
    expect(challengeTermEnd("2026-09-15T09:30:00.000Z")).toBe("2027-03-15T09:30:00.000Z");
  });

  it("clamps to the end of a short month instead of overflowing into the next", () => {
    // Six months from Aug 31 is the end of February. Date's own month math
    // rolls "Feb 31" forward to Mar 3, which would move a refund deadline.
    expect(challengeTermEnd("2026-08-31T00:00:00.000Z")).toBe("2027-02-28T00:00:00.000Z");
    // And it has to find the 29th in a leap year.
    expect(challengeTermEnd("2027-08-31T00:00:00.000Z")).toBe("2028-02-29T00:00:00.000Z");
  });

  it("computes in UTC, so a server west of UTC doesn't shift the date", () => {
    // Local-time month math slides across a day boundary and a DST change.
    expect(challengeTermEnd("2026-11-01T00:30:00.000Z")).toBe("2027-05-01T00:30:00.000Z");
  });

  it("does not enroll monthly subscribers", () => {
    expect(describeEnrollment(joined({ interval: "monthly" }), signupMs).enrolled).toBe(false);
  });

  it("does not re-enroll someone who subscribes after their window closed", () => {
    // The lapsed-subscriber case: they come back months later and start a new
    // bi-annual subscription. The offer was over long before.
    const late = joined({ subscriptionStartedAt: iso(signupMs + 200 * DAY) });
    expect(describeEnrollment(late, signupMs + 201 * DAY).enrolled).toBe(false);
  });

  it("counts down, and stops at zero when the term is over", () => {
    const start = signupMs + DAY;
    const end = new Date(challengeTermEnd(iso(start))).getTime();
    expect(describeEnrollment(joined(), end - 10 * DAY).daysLeft).toBe(10);
    const after = describeEnrollment(joined(), end + DAY);
    expect(after.enrolled).toBe(false);
    expect(after.daysLeft).toBe(0);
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
    const e = describeEnrollment(joined({ interval: "monthly", force: true }), signupMs + 2 * DAY);
    expect(e.enrolled).toBe(true);
    // The term is still the REAL six months from the subscription start.
    expect(e.endsAt).toBe(challengeTermEnd(iso(signupMs + DAY)));
  });

  it("enrolls someone whose window closed long ago", () => {
    const late = joined({ subscriptionStartedAt: iso(signupMs + 200 * DAY), force: true });
    expect(describeEnrollment(late, signupMs + 201 * DAY).enrolled).toBe(true);
  });

  it("falls back to signup when the account has no subscription at all", () => {
    const e = describeEnrollment(
      { subscriptionStartedAt: null, accountCreatedAt: SIGNED_UP, force: true },
      signupMs + DAY,
    );
    expect(e.enrolled).toBe(true);
    expect(e.startedAt).toBe(SIGNED_UP);
    expect(e.endsAt).toBe(challengeTermEnd(SIGNED_UP));
  });

  it("still expires — forcing enrollment does not stop the clock", () => {
    const end = new Date(challengeTermEnd(iso(signupMs + DAY))).getTime();
    expect(describeEnrollment(joined({ force: true }), end + DAY).enrolled).toBe(false);
  });

  it("changes nothing for an account that is not forced", () => {
    // The whole switch has to be inert by default, or it stops being a switch.
    expect(describeEnrollment(joined({ interval: "monthly" }), signupMs).enrolled).toBe(false);
    expect(describeEnrollment({ force: false }, signupMs).enrolled).toBe(false);
  });
});

describe("summarizeChallengeProgress", () => {
  const base = {
    campaignsBuilt: 2,
    activeDays: RUN_DAYS_TARGET,
    spendUsd: 900,
    madeBackUsd: 0,
    subscriptionUsd: 299,
  };

  it("ticks every rule once all three are cleared", () => {
    const { rules, rulesMet } = summarizeChallengeProgress(base);
    expect(rules).toHaveLength(3);
    expect(rules.every((r) => r.done)).toBe(true);
    expect(rulesMet).toBe(3);
  });

  it("sets the spend floor at 3x and the results target at the subscription", () => {
    const { rules, result } = summarizeChallengeProgress(base);
    expect(rules.find((r) => r.key === "spend").target).toBe(897);
    // Results is measured against what they PAID, not the 3x spend floor —
    // making back the subscription is the whole question.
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
