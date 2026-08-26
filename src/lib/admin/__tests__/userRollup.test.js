import { describe, it, expect } from "vitest";
import { rollupUsers } from "../userRollup";

const authUsers = [
  { id: "u1", email: "old@x.com", created_at: "2026-08-01T00:00:00Z", provider: "email" },
  { id: "u2", email: "new@x.com", created_at: "2026-08-20T00:00:00Z", provider: "google" },
];

describe("rollupUsers", () => {
  it("returns newest signup first", () => {
    const out = rollupUsers({ authUsers });
    expect(out.map((u) => u.userId)).toEqual(["u2", "u1"]);
  });

  it("keeps a signup whose profile row never landed", () => {
    const out = rollupUsers({ authUsers, profiles: [{ user_id: "u1", email: "old@x.com" }] });
    const orphan = out.find((u) => u.userId === "u2");
    expect(orphan).toBeDefined();
    expect(orphan.hasProfile).toBe(false);
    expect(orphan.email).toBe("new@x.com");
    expect(orphan.onboarding.label).toBe("Never started");
  });

  it("splits ledger movement into spent and granted", () => {
    const [u] = rollupUsers({
      authUsers: [authUsers[1]],
      ledger: [
        { user_id: "u2", delta: 3000, est_cost_usd: 0 },
        { user_id: "u2", delta: -120, est_cost_usd: 0.12 },
        { user_id: "u2", delta: -80, est_cost_usd: 0.08 },
      ],
    });
    expect(u.creditsSpent).toBe(200);
    expect(u.creditsGranted).toBe(3000);
    expect(u.costUsd).toBeCloseTo(0.2);
  });

  it("shows the business they onboarded with, not the newest one", () => {
    const [u] = rollupUsers({
      authUsers: [authUsers[1]],
      businesses: [
        { user_id: "u2", business_name: "Second", created_at: "2026-08-21T00:00:00Z" },
        { user_id: "u2", business_name: "First", created_at: "2026-08-20T00:00:00Z" },
      ],
    });
    expect(u.business).toBe("First");
  });

  it("counts a disconnected Meta row as not connected", () => {
    const [u] = rollupUsers({
      authUsers: [authUsers[1]],
      integrations: [
        { user_id: "u2", platform: "meta", is_active: false, ad_account_id: "act_1" },
      ],
    });
    expect(u.metaConnected).toBe(false);
  });

  it("counts activity per user without leaking another user's rows", () => {
    const out = rollupUsers({
      authUsers,
      conversations: [{ user_id: "u1" }, { user_id: "u1" }, { user_id: "u2" }],
      campaignPlans: [{ user_id: "u1" }],
    });
    const byId = Object.fromEntries(out.map((u) => [u.userId, u]));
    expect(byId.u1.counts.conversations).toBe(2);
    expect(byId.u2.counts.conversations).toBe(1);
    expect(byId.u2.counts.campaigns).toBe(0);
  });

  it("prefers the name they gave onboarding over the one Google guessed", () => {
    const [u] = rollupUsers({
      authUsers: [{ ...authUsers[1], full_name: "A. Sheagley" }],
      profiles: [{ user_id: "u2", full_name: "Austin Sheagley" }],
    });
    expect(u.name).toBe("Austin Sheagley");
  });

  it("falls back to the Google name for accounts predating the name step", () => {
    // Every account on file at the time had null f_name/l_name/full_name, so
    // without this the new column would read empty for all of them.
    const [u] = rollupUsers({
      authUsers: [{ ...authUsers[1], full_name: "Austin Sheagley" }],
      profiles: [{ user_id: "u2", full_name: null }],
    });
    expect(u.name).toBe("Austin Sheagley");
  });

  it("reads last active off the newest conversation, not the newest sign-in", () => {
    // An admin opening this account from the Users tab mints a session and bumps
    // last_sign_in_at, so sourcing the column from there would turn "are they
    // still using Blot?" into "did I look at them recently?".
    const [u] = rollupUsers({
      authUsers: [{ ...authUsers[1], last_sign_in_at: "2026-08-25T00:00:00Z" }],
      conversations: [
        { user_id: "u2", updated_at: "2026-08-11T00:00:00Z" },
        { user_id: "u2", updated_at: "2026-08-14T00:00:00Z" },
        { user_id: "u2", updated_at: "2026-08-12T00:00:00Z" },
      ],
    });
    expect(u.lastActiveAt).toBe("2026-08-14T00:00:00Z");
    expect(u.counts.conversations).toBe(3);
  });

  it("leaves last active null for an account that never chatted", () => {
    const [u] = rollupUsers({
      authUsers: [{ ...authUsers[1], last_sign_in_at: "2026-08-25T00:00:00Z" }],
    });
    expect(u.lastActiveAt).toBeNull();
  });

  it("defaults an account with no credits row to the free plan at zero", () => {
    const [u] = rollupUsers({ authUsers: [authUsers[1]] });
    expect(u.plan).toBe("free");
    expect(u.purchased).toBe(0);
    expect(u.creditsSpent).toBe(0);
  });
});
