import { describe, it, expect, vi, beforeEach } from "vitest";

const sendNotification = vi.fn();
const ensureVapid = vi.fn();
const createAdminClient = vi.fn();

vi.mock("../vapid", () => ({ ensureVapid, webpush: { sendNotification } }));
vi.mock("@/services/database/admin", () => ({ createAdminClient }));

const { sendAdminPush } = await import("../sendAdminPush");

/** Minimal PostgREST stub: records the delete/update it was asked to perform. */
function stubDb(rows) {
  const calls = { deleted: null, updated: null };
  createAdminClient.mockReturnValue({
    from: () => ({
      select: async () => ({ data: rows, error: null }),
      delete: () => ({ in: async (_c, ids) => ((calls.deleted = ids), { error: null }) }),
      update: (patch) => ({
        in: async (_c, ids) => ((calls.updated = { patch, ids }), { error: null }),
      }),
    }),
  });
  return calls;
}

const sub = (id) => ({ id, endpoint: `https://push/${id}`, p256dh: "k", auth: "a" });
const gone = (statusCode) => Object.assign(new Error("gone"), { statusCode });

beforeEach(() => {
  sendNotification.mockReset();
  ensureVapid.mockReset().mockReturnValue(true);
  createAdminClient.mockReset();
});

describe("sendAdminPush", () => {
  it("does nothing, and never touches the database, when VAPID is unconfigured", async () => {
    ensureVapid.mockReturnValue(false);
    await expect(sendAdminPush({ title: "x" })).resolves.toEqual({ sent: 0, removed: 0 });
    expect(createAdminClient).not.toHaveBeenCalled();
  });

  it("sends to every registered device", async () => {
    const calls = stubDb([sub("a"), sub("b")]);
    sendNotification.mockResolvedValue({});
    await expect(sendAdminPush({ title: "New signup", body: "x@y.com" })).resolves.toEqual({
      sent: 2,
      removed: 0,
    });
    expect(sendNotification).toHaveBeenCalledTimes(2);
    expect(calls.updated.ids).toEqual(["a", "b"]);
  });

  // 410 is how a browser says "this device is gone for good". Leaving the row
  // means retrying a dead endpoint on every future signup, forever.
  it.each([404, 410])("deletes a subscription the push service reports as %i", async (code) => {
    const calls = stubDb([sub("dead"), sub("live")]);
    sendNotification.mockImplementation((s) =>
      s.endpoint.endsWith("dead") ? Promise.reject(gone(code)) : Promise.resolve({})
    );
    await expect(sendAdminPush({ title: "x" })).resolves.toEqual({ sent: 1, removed: 1 });
    expect(calls.deleted).toEqual(["dead"]);
    expect(calls.updated.ids).toEqual(["live"]);
  });

  // A 500 from the push service is transient. Deleting on it would unsubscribe
  // a working phone because FCM had a bad minute.
  it("keeps a subscription when the failure is transient", async () => {
    const calls = stubDb([sub("a")]);
    sendNotification.mockRejectedValue(gone(500));
    await expect(sendAdminPush({ title: "x" })).resolves.toEqual({ sent: 0, removed: 0 });
    expect(calls.deleted).toBeNull();
  });

  it("carries the click-through url and tag in the payload", async () => {
    stubDb([sub("a")]);
    sendNotification.mockResolvedValue({});
    await sendAdminPush({ title: "New signup", body: "x@y.com", tag: "signup-1" });
    const payload = JSON.parse(sendNotification.mock.calls[0][1]);
    expect(payload).toEqual({
      title: "New signup",
      body: "x@y.com",
      url: "/admin/users",
      tag: "signup-1",
    });
  });
});
