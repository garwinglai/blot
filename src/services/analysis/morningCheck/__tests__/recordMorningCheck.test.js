import { describe, it, expect, vi } from "vitest";
import { recordMorningCheck } from "../recordMorningCheck";

const admin = () => {
  const insert = vi.fn(async () => ({ error: null }));
  return { client: { from: () => ({ insert }) }, insert };
};
const check = (over = {}) => ({ morning_note: "Nothing new today.", what_would_differ: "", full_read_needed: false, ...over });

describe("recordMorningCheck", () => {
  it("keeps a quiet check with its note and grade", async () => {
    const { client, insert } = admin();
    await recordMorningCheck(client, { userId: "u1", metaCampaignId: 123, first: { decision: "quiet", check: check(), brief: { verdict: "watch" } } });
    expect(insert).toHaveBeenCalledWith({ user_id: "u1", campaign_id: "123", note: "Nothing new today.", asked_for_full_read: false, reason: null, verdict: "watch" });
  });
  it("keeps a check that asked for a full read, with why", async () => {
    const { client, insert } = admin();
    await recordMorningCheck(client, { userId: "u1", metaCampaignId: "c1", first: { decision: "full_read", why: "spend stopped", check: check({ full_read_needed: true }) } });
    expect(insert.mock.calls[0][0]).toMatchObject({ asked_for_full_read: true, reason: "spend stopped" });
  });
  it("writes nothing when no check ran (safety net, no earlier read, check failed)", async () => {
    const { client, insert } = admin();
    await recordMorningCheck(client, { userId: "u1", metaCampaignId: "c1", first: { decision: "full_read", why: "safety net" } });
    expect(insert).not.toHaveBeenCalled();
  });
});
