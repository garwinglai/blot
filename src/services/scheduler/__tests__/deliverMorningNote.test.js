import { describe, it, expect, vi } from "vitest";
import { deliverMorningNote } from "../deliverMorningNote";

const admin = () => {
  const insert = vi.fn(async () => ({ error: null }));
  return { insert, client: { from: vi.fn(() => ({ insert })) } };
};
const schedule = { id: "s1", user_id: "u1", name: "Daily", notify_in_app: true, notify_email: true };
const campaign = { id: "c1", name: "Spring", meta_campaign_id: "m1" };

describe("deliverMorningNote", () => {
  it("puts the note itself in the bell, opening the report", async () => {
    const { insert, client } = admin();
    await deliverMorningNote(client, { schedule, campaign, result: { morning_note: "ROAS held at 2.1x.", composite_health: "watch" } });
    const row = insert.mock.calls[0][0];
    expect(row).toMatchObject({ user_id: "u1", campaign_id: "m1", type: "scheduled_report", body: "ROAS held at 2.1x." });
    expect(row.metadata).toMatchObject({ kind: "morning_check", campaign_entity_id: "c1" });
  });

  it("respects the schedule's in-app switch", async () => {
    const { insert, client } = admin();
    await deliverMorningNote(client, { schedule: { ...schedule, notify_in_app: false }, campaign, result: { morning_note: "x" } });
    expect(insert).not.toHaveBeenCalled();
  });
});
