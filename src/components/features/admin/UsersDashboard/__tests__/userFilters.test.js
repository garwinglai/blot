import { describe, it, expect } from "vitest";
import { filterUsers, matchesFilter } from "../userFilters";

const user = (over = {}) => ({
  userId: "u1",
  email: "a@x.com",
  business: "Homitage",
  name: null,
  plan: "free",
  onboarding: { done: false, started: true, stepId: "paywall" },
  ...over,
});

describe("matchesFilter", () => {
  it("counts a paywall drop-off as stalled and as paywall", () => {
    const u = user();
    expect(matchesFilter(u, "stalled")).toBe(true);
    expect(matchesFilter(u, "paywall")).toBe(true);
    expect(matchesFilter(u, "completed")).toBe(false);
  });

  it("excludes a signup who never started from stalled", () => {
    const u = user({ onboarding: { done: false, started: false, stepId: "website-url" } });
    expect(matchesFilter(u, "stalled")).toBe(false);
  });

  it("does not call a finished user stalled", () => {
    const u = user({ onboarding: { done: true, started: true, stepId: null } });
    expect(matchesFilter(u, "stalled")).toBe(false);
    expect(matchesFilter(u, "completed")).toBe(true);
  });

  it("treats any non-free plan as paying", () => {
    expect(matchesFilter(user({ plan: "light" }), "paying")).toBe(true);
    expect(matchesFilter(user(), "paying")).toBe(false);
  });
});

describe("filterUsers", () => {
  it("matches on business name as well as email", () => {
    const users = [user(), user({ userId: "u2", email: "b@x.com", business: "Other" })];
    expect(filterUsers(users, { query: "homitage" })).toHaveLength(1);
    expect(filterUsers(users, { query: "b@x" })).toHaveLength(1);
  });

  it("applies search and filter together", () => {
    const users = [
      user(),
      user({ userId: "u2", email: "b@x.com", business: "Homitage Two", onboarding: { done: true, started: true, stepId: null } }),
    ];
    expect(filterUsers(users, { query: "homitage", filter: "paywall" })).toHaveLength(1);
  });
});
