import { describe, it, expect } from "vitest";
import { enrollInTutorial } from "../enrollTutorial";

/** A tiny stand-in for the two tables enrolment touches. */
function fakeDb({ tutorial = null, insertFails = false } = {}) {
  const writes = { profile: null, inserted: null };
  const from = (table) => {
    if (table === "user_profiles") return {
      select: () => ({ eq: () => ({ single: async () => ({ data: { getting_started: tutorial ? { tutorial } : {} } }) }) }),
      update: (row) => { writes.profile = row; return { eq: async () => ({}) }; },
    };
    return {
      insert: (row) => {
        writes.inserted = row;
        return { select: () => ({ single: async () => insertFails ? { data: null, error: { message: "nope" } } : { data: { id: "conv-1" } } }) };
      },
    };
  };
  return { db: { from }, writes };
}

describe("enrollInTutorial", () => {
  it("makes the tutorial thread and links it in the same write", async () => {
    const { db, writes } = fakeDb();
    expect(await enrollInTutorial(db, "u1")).toBe("conv-1");
    expect(writes.inserted).toEqual({ user_id: "u1", title: "Welcome tutorial", metadata: { welcome_tutorial: true } });
    expect(writes.profile.getting_started.tutorial.conversation_id).toBe("conv-1");
  });

  it("still enrols when the thread cannot be made, and the browser makes it", async () => {
    const { db, writes } = fakeDb({ insertFails: true });
    expect(await enrollInTutorial(db, "u1")).toBeNull();
    expect(writes.profile.getting_started.tutorial.started_at).toBeTruthy();
  });

  it("never re-enrols, and hands back the thread it already has", async () => {
    const { db, writes } = fakeDb({ tutorial: { started_at: "x", conversation_id: "old" } });
    expect(await enrollInTutorial(db, "u1")).toBe("old");
    expect(writes.inserted).toBeNull();
    expect(writes.profile).toBeNull();
  });

  it("marks the signup product pull running in the enrolment write", async () => {
    const { db, writes } = fakeDb();
    await enrollInTutorial(db, "u1", { pullingProducts: true });
    const t = writes.profile.getting_started.tutorial;
    expect(t.done.site_scan).toBe(t.started_at);
  });

  it("marks nothing running when there is no pull", async () => {
    const { db, writes } = fakeDb();
    await enrollInTutorial(db, "u1");
    expect(writes.profile.getting_started.tutorial.done.site_scan).toBeUndefined();
  });
});
