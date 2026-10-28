/**
 * A pause the table refuses must say nothing. The row is unchanged, so the sweep finds it again
 * on the next tick, and a note written anyway repeats every tick.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const emailStoppedWatching = vi.fn().mockResolvedValue(true);
vi.mock("../stoppedWatchingEmail", () => ({ emailStoppedWatching }));

const { pauseSchedule } = await import("../pauseSchedule");

function client(updateError) {
  const inserted = [];
  return {
    inserted,
    from: (table) => ({
      update: () => ({ eq: async () => ({ error: updateError }) }),
      insert: (row) => {
        inserted.push({ table, row });
        return Promise.resolve({ error: null });
      },
    }),
  };
}

const SCHEDULE = { id: "s1", user_id: "u1", name: "Morning check", meta_campaign_id: "1" };

beforeEach(() => vi.clearAllMocks());

describe("pauseSchedule", () => {
  it("posts the note once the pause is saved", async () => {
    const admin = client(null);
    const out = await pauseSchedule(admin, SCHEDULE, "never_launched", "Acme");
    expect(out.paused).toBe(true);
    expect(admin.inserted).toHaveLength(1);
  });

  it("says nothing when the pause is refused", async () => {
    const admin = client({ message: "violates check constraint" });
    const out = await pauseSchedule(admin, SCHEDULE, "never_launched", "Acme");
    expect(out).toMatchObject({ paused: false, error: "violates check constraint" });
    expect(admin.inserted).toHaveLength(0);
    expect(emailStoppedWatching).not.toHaveBeenCalled();
  });
});
