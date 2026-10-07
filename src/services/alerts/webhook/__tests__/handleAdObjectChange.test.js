import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/services/integrations/meta", () => ({ createMetaClient: vi.fn() }));
vi.mock("../../spendWatch/deliverAlerts", () => ({ deliverAlerts: vi.fn(async (_a, _u, problems) => ({ sent: problems.length, cleared: 0 })) }));
vi.mock("../../spendWatch/watchedCampaigns", () => ({
  watchedCampaignName: vi.fn(async () => "Spring Sale"),
  ownerHasWatchedCampaign: vi.fn(async () => true),
}));
import { createMetaClient } from "@/services/integrations/meta";
import { deliverAlerts } from "../../spendWatch/deliverAlerts";
import { ownerHasWatchedCampaign, watchedCampaignName } from "../../spendWatch/watchedCampaigns";
import { handleAdObjectChange, fetchAdObject, objectSnapshot } from "../handleAdObjectChange";
import { detectProblems } from "../../spendWatch/detectProblems";

const owners = [{ user_id: "u1", access_token: "t" }];
const admin = (openAlerts = []) => {
  const q = { select: () => q, eq: () => q, is: () => q, gte: () => q, in: async () => ({ data: owners }), limit: async () => ({ data: openAlerts }) };
  return { from: () => q };
};
const obj = (over) => ({ id: "a1", name: "Hero", level: "ad", effectiveStatus: "ACTIVE", issues: [], campaignId: "c1", ...over });

describe("objectSnapshot + detectProblems", () => {
  const run = (o) => detectProblems(objectSnapshot(o, "Spring Sale", "act_1")).map((p) => p.key);
  it("a rejected ad", () => expect(run(obj({ effectiveStatus: "DISAPPROVED" }))).toEqual(["ad_rejected:a1"]));
  it("a flagged ad set", () => expect(run(obj({ id: "s1", level: "adset", effectiveStatus: "WITH_ISSUES", issues: ["No payment."] }))).toEqual(["flagged:s1"]));
  it("a campaign with issues", () => expect(run(obj({ id: "c1", level: "campaign", effectiveStatus: "WITH_ISSUES" }))).toEqual(["not_running:c1"]));
  it("a healthy ad says nothing, and no spend alert can fire from a webhook", () => expect(run(obj({}))).toEqual([]));
});

describe("handleAdObjectChange", () => {
  beforeEach(() => { deliverAlerts.mockClear(); watchedCampaignName.mockClear(); ownerHasWatchedCampaign.mockClear(); });
  const fetchObject = vi.fn(async () => obj({ effectiveStatus: "DISAPPROVED" }));
  beforeEach(() => fetchObject.mockClear());

  it("reads the object fresh, then alerts through the shared pipeline, clearing only status kinds", async () => {
    const res = await handleAdObjectChange(admin(), "123", { id: "a1", level: "AD" }, { fetchObject: async () => obj({ effectiveStatus: "DISAPPROVED" }) });
    expect(res).toEqual({ sent: 1, owners: 1, read: 1 });
    const [, userId, problems, checked, opts] = deliverAlerts.mock.calls[0];
    expect(userId).toBe("u1");
    expect(problems[0].key).toBe("ad_rejected:a1");
    expect([...checked]).toEqual(["a1"]);
    expect(opts.clearKinds).toEqual(["ad_rejected", "flagged", "not_running"]);
  });

  it("skips a campaign Blot isn't watching (no agent, or not paying)", async () => {
    watchedCampaignName.mockResolvedValueOnce(null);
    await handleAdObjectChange(admin(), "123", { id: "a1" }, { fetchObject: async () => obj({ effectiveStatus: "DISAPPROVED" }) });
    expect(deliverAlerts).not.toHaveBeenCalled();
  });

  it("never reads Meta for a creative", async () => {
    const res = await handleAdObjectChange(admin(), "123", { id: "cr1", level: "CREATIVE" }, { field: "in_process_ad_objects", fetchObject });
    expect(res.skipped).toBe("creative");
    expect(fetchObject).not.toHaveBeenCalled();
  });

  it("never reads Meta for an owner with nothing watched", async () => {
    ownerHasWatchedCampaign.mockResolvedValueOnce(false);
    await handleAdObjectChange(admin(), "123", { id: "a1", level: "AD", status_name: "DISAPPROVED" }, { field: "in_process_ad_objects", fetchObject });
    expect(fetchObject).not.toHaveBeenCalled();
  });

  it("an ad that came out fine costs no Meta call unless it clears an open alert", async () => {
    const fine = { id: "a1", level: "AD", status_name: "Active" };
    expect((await handleAdObjectChange(admin(), "123", fine, { field: "in_process_ad_objects", fetchObject })).read).toBe(0);
    expect(fetchObject).not.toHaveBeenCalled();
    expect((await handleAdObjectChange(admin([{ id: "n1" }]), "123", fine, { field: "in_process_ad_objects", fetchObject })).read).toBe(1);
  });

  it("reads Meta for a rejection, a flag, or a status it doesn't know", async () => {
    for (const [field, status_name] of [["in_process_ad_objects", "DISAPPROVED"], ["with_issues_ad_objects", undefined], ["in_process_ad_objects", "SOMETHING_NEW"], ["in_process_ad_objects", undefined]]) {
      expect((await handleAdObjectChange(admin(), "123", { id: "a1", level: "AD", status_name }, { field, fetchObject })).read).toBe(1);
    }
  });

  it("ignores a payload with no object id", async () => {
    expect((await handleAdObjectChange(admin(), "123", {})).skipped).toBe("no object id");
  });
});

describe("fetchAdObject", () => {
  it("asks Meta what the object is when the webhook doesn't say", async () => {
    const request = vi.fn()
      .mockResolvedValueOnce({ id: "s1", metadata: { type: "adset" } })
      .mockResolvedValueOnce({ id: "s1", name: "Broad", effective_status: "WITH_ISSUES", issues_info: [{ error_summary: "No payment." }], campaign_id: "c1" });
    createMetaClient.mockReturnValue({ request });
    expect(await fetchAdObject("t", "s1")).toEqual({ id: "s1", name: "Broad", level: "adset", effectiveStatus: "WITH_ISSUES", issues: ["No payment."], campaignId: "c1" });
  });

  it("a campaign is its own campaign", async () => {
    createMetaClient.mockReturnValue({ request: vi.fn().mockResolvedValue({ id: "c1", name: "Spring", effective_status: "ACTIVE" }) });
    expect((await fetchAdObject("t", "c1", "CAMPAIGN")).campaignId).toBe("c1");
  });
});
