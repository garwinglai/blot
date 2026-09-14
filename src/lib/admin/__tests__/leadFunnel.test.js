import { describe, it, expect } from "vitest";
import { reachedStage, rollupLeadFunnel } from "../leadFunnel";

const lead = (over = {}) => ({
  id: "l1",
  email: null,
  website_url: null,
  stage: "arrived",
  identity: null,
  industry: null,
  claimed_by: null,
  claimed_at: null,
  created_at: "2026-09-01T00:00:00Z",
  updated_at: "2026-09-01T00:00:00Z",
  ...over,
});

const profile = (over = {}) => ({
  user_id: "u1",
  email: "a@b.com",
  created_at: "2026-09-01T00:00:00Z",
  updated_at: "2026-09-01T00:00:00Z",
  onboarding_completed: false,
  onboarding_completed_at: null,
  onboarding_state: null,
  ...over,
});

describe("reachedStage", () => {
  it("reports a page view as arrived", () => {
    expect(reachedStage(lead())).toBe("arrived");
  });

  it("promotes a row that has an email, whatever the stage column says", () => {
    expect(reachedStage(lead({ stage: "arrived", email: "a@b.com" }))).toBe("identify");
  });

  /**
   * The stage column moves backwards: closing the signup form rewrites it to
   * `done`, and correcting a website rewrites it to `identify`. A row with an
   * industry answer reached `done` whatever the column says.
   */
  it("does not believe a stage that has moved backwards", () => {
    const row = lead({ stage: "identify", email: "a@b.com", identity: {}, industry: "Pets" });
    expect(reachedStage(row)).toBe("done");
  });

  it("never downgrades a stage the row has legitimately reached", () => {
    expect(reachedStage(lead({ stage: "signup", email: "a@b.com" }))).toBe("signup");
  });
});

describe("rollupLeadFunnel", () => {
  it("counts each step as everyone who reached it or beyond", () => {
    const { funnel } = rollupLeadFunnel({
      leads: [
        lead({ id: "a" }), // page view only
        lead({ id: "b", stage: "identify", email: "b@x.com", website_url: "https://x.com" }),
        lead({ id: "c", stage: "done", email: "c@x.com", website_url: "https://c.com", industry: "Pets" }),
        lead({ id: "d", stage: "signup", email: "d@x.com", website_url: "https://d.com", claimed_by: "u1" }),
      ],
      profiles: [
        profile({
          user_id: "u1",
          onboarding_completed: true,
          onboarding_state: { currentStep: 7, businessConfirmed: true },
        }),
      ],
    });

    expect(funnel).toEqual({
      arrived: 4,
      gaveEmail: 3,
      sawReport: 2, // c saw it; d has an account so is counted past it
      createdAccount: 1,
      finishedOnboarding: 1,
      markedByHand: 0,
    });
  });

  /**
   * Completion is derived from businessConfirmed, not onboarding_completed. Some
   * accounts had the flag set by hand to unblock credits, and counting them
   * would inflate the funnel.
   */
  it("does not count an account that was marked complete by hand", () => {
    const { funnel, people } = rollupLeadFunnel({
      leads: [],
      profiles: [
        profile({
          user_id: "u9",
          onboarding_completed: true,
          onboarding_state: { currentStep: 2, businessConfirmed: false },
        }),
      ],
    });
    expect(funnel.finishedOnboarding).toBe(0);
    expect(funnel.markedByHand).toBe(1);
    // Still unblocked in the product — the flag is doing its other job, and
    // reverting it would re-strand them outside credits.
    expect(people[0].account.unblocked).toBe(true);
    expect(people[0].account.label).toBe("Marked complete by hand");
  });

  it("counts someone who actually confirmed their business", () => {
    const { funnel } = rollupLeadFunnel({
      leads: [],
      profiles: [
        profile({
          user_id: "u8",
          onboarding_completed: true,
          onboarding_state: { currentStep: 7, businessConfirmed: true },
        }),
      ],
    });
    expect(funnel.finishedOnboarding).toBe(1);
    expect(funnel.markedByHand).toBe(0);
  });

  it("includes accounts that predate /start, so the last step is never short", () => {
    const { funnel, people } = rollupLeadFunnel({
      leads: [],
      profiles: [profile({ user_id: "old", onboarding_completed: true })],
    });
    expect(funnel.createdAccount).toBe(1);
    expect(people[0].stageLabel).toBe("Signed up before /start existed");
  });

  it("does not double-count an account that has a lead", () => {
    const { people } = rollupLeadFunnel({
      leads: [lead({ claimed_by: "u1", email: "a@b.com" })],
      profiles: [profile({ user_id: "u1" })],
    });
    expect(people).toHaveLength(1);
    expect(people[0].account.userId).toBe("u1");
  });

  it("shows the account's step, not the frozen lead stage, once claimed", () => {
    const { people } = rollupLeadFunnel({
      leads: [lead({ stage: "signup", email: "a@b.com", claimed_by: "u1" })],
      profiles: [
        profile({
          user_id: "u1",
          onboarding_state: { claimedFromLead: true, currentStep: 1, businessConfirmed: true },
        }),
      ],
    });
    expect(people[0].account.done).toBe(false);
    expect(people[0].account.label).toBeTruthy();
  });

  /**
   * A claimed lead whose profile is gone is a deleted account, not an abandoned
   * signup. Their stage froze at `signup` when they converted.
   */
  it("tells a deleted account apart from someone who bailed at the signup form", () => {
    const { people, funnel } = rollupLeadFunnel({
      leads: [lead({ stage: "signup", email: "gone@x.com", claimed_by: "deleted-user" })],
      profiles: [],
    });
    expect(people[0].accountDeleted).toBe(true);
    expect(people[0].stageLabel).toBe("Signed up, account since deleted");
    // Not a current customer, so it must not inflate the conversion count.
    expect(funnel.createdAccount).toBe(0);
  });

  it("marks a page-view-only row as having no email to chase", () => {
    const { people } = rollupLeadFunnel({ leads: [lead()], profiles: [] });
    expect(people[0].isAnonymous).toBe(true);
    expect(people[0].email).toBeNull();
  });
});
