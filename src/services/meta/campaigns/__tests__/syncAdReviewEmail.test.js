/**
 * The campaign header promises "we'll notify you when they're live". The bell alone
 * didn't keep that promise for an owner who pushed and walked away for the 24-hour
 * review, so the approval also goes out by email: once per campaign, worded for
 * live vs still paused, and only by the caller that won the notification, because
 * a webhook burst and the hourly backup can run the check at the same moment.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

const request = vi.fn();
vi.mock("@/services/integrations/meta", () => ({ createMetaClient: () => ({ request }) }));
const maybeSendAlert = vi.fn();
vi.mock("@/services/email/campaignAlerts", () => ({ maybeSendAlert: (...a) => maybeSendAlert(...a) }));

const { syncAdReviewStatus } = await import("../syncAdReview");
const { approvedCopy } = await import("../approvedCopy");

const CAMPAIGN = { id: "c-1", name: "Leads | Blot", meta_campaign_id: "m-1" };

// An in-memory notifications table shared by every caller, so a race is real: each
// caller's "already notified?" read can happen before anyone has inserted.
function db({ rows = [], insertError = null } = {}) {
  let seq = 0;
  const table = rows;
  const from = (name) => {
    const filters = [];
    let op = "select";
    let payload = null;
    const q = {
      select: () => q,
      eq: (k, v) => { filters.push([k, v]); return q; },
      not: () => q, gte: () => q, order: () => q,
      limit: () => q,
      insert: (row) => { op = "insert"; payload = row; return q; },
      delete: () => { op = "delete"; return q; },
      single: async () => run(),
      then: (res) => res(run()),
    };
    function run() {
      if (name === "campaigns") return { data: [CAMPAIGN] };
      const match = (r) => filters.every(([k, v]) => r[k] === v);
      if (op === "insert") {
        if (insertError) return { data: null, error: insertError };
        const r = { ...payload, id: `n${++seq}` };
        table.push(r);
        return { data: { id: r.id }, error: null };
      }
      if (op === "delete") {
        const i = table.findIndex(match);
        if (i >= 0) table.splice(i, 1);
        return { error: null };
      }
      return { data: table.filter(match).slice(0, 1) };
    }
    return q;
  };
  return { table, client: { from } };
}

const ads = (...states) => request.mockResolvedValue({ data: states.map((s, i) => ({ id: `a${i}`, effective_status: s })) });

beforeEach(() => { request.mockReset(); maybeSendAlert.mockReset(); });

describe("the approval email", () => {
  it("goes out once the last ad clears, linking to the campaign", async () => {
    ads("ACTIVE", "ACTIVE");
    const { client, table } = db();
    await syncAdReviewStatus(client, "u-1", "tok", "act_1");
    expect(table).toHaveLength(1);
    expect(maybeSendAlert).toHaveBeenCalledTimes(1);
    const [, userId, category, payload] = maybeSendAlert.mock.calls[0];
    expect([userId, category]).toEqual(["u-1", "ads_approved"]);
    expect(payload.title).toBe("Your ads are live on Meta");
    expect(payload.ctaPath).toBe("/home?panel=campaigns&cid=c-1");
  });

  it("goes out ONCE when three webhook pings and the hourly check race", async () => {
    ads("ACTIVE", "ACTIVE", "ACTIVE");
    const { client, table } = db();
    await Promise.all([1, 2, 3, 4].map(() => syncAdReviewStatus(client, "u-1", "tok", "act_1")));
    expect(maybeSendAlert).toHaveBeenCalledTimes(1);
    expect(table).toHaveLength(1);
  });

  it("waits while any ad is still in review", async () => {
    ads("ACTIVE", "PENDING_REVIEW");
    await syncAdReviewStatus(db().client, "u-1", "tok", "act_1");
    expect(maybeSendAlert).not.toHaveBeenCalled();
  });

  it("is never sent twice: an existing notification means it already went", async () => {
    ads("ACTIVE");
    const rows = [{ id: "old", user_id: "u-1", campaign_id: "c-1", type: "meta_review_approved" }];
    await syncAdReviewStatus(db({ rows }).client, "u-1", "tok", "act_1");
    expect(maybeSendAlert).not.toHaveBeenCalled();
    expect(request).not.toHaveBeenCalled();
  });

  it("is not sent when the bell row failed, so the next check can retry both", async () => {
    ads("ACTIVE");
    await syncAdReviewStatus(db({ insertError: { message: "x" } }).client, "u-1", "tok", "act_1");
    expect(maybeSendAlert).not.toHaveBeenCalled();
  });

  it("says passed review, not live, when the approved ads are still paused", async () => {
    ads("PAUSED", "CAMPAIGN_PAUSED");
    await syncAdReviewStatus(db().client, "u-1", "tok", "act_1");
    expect(maybeSendAlert.mock.calls[0][3].title).toBe("Your ads passed Meta review");
  });
});

describe("approvedCopy", () => {
  it("never says live about a paused campaign, and keeps copy free of dashes and semicolons", () => {
    const paused = approvedCopy("X", false);
    expect(`${paused.title} ${paused.body} ${paused.emailBody}`).not.toMatch(/\blive on\b|running now/);
    for (const c of [approvedCopy("X", true), paused]) {
      expect(`${c.title} ${c.body} ${c.emailBody}`).not.toMatch(/[—;]/);
    }
  });
});
