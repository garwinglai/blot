import { describe, it, expect, vi, beforeEach } from "vitest";

// The invariant under test: the Stripe subscription is ended BEFORE the auth
// user is deleted, and a failure to end it stops the deletion. Getting this
// backwards bills a customer who no longer has an account to cancel from.
const mockState = {
  user: { id: "u1" },
  authError: null,
  cancelResult: { ok: true, canceled: true },
  deleteUserError: null,
  calls: [],
};

vi.mock("@/services/database/server", () => ({
  createClient: async () => ({
    auth: {
      getUser: async () => ({
        data: { user: mockState.user },
        error: mockState.authError,
      }),
    },
  }),
}));

vi.mock("@/services/database/admin", () => ({
  createAdminClient: () => ({
    auth: {
      admin: {
        deleteUser: async (id) => {
          mockState.calls.push(`deleteUser:${id}`);
          return { error: mockState.deleteUserError };
        },
      },
    },
  }),
}));

vi.mock("@/lib/billing/cancelSubscriptionNow", () => ({
  cancelSubscriptionNow: async (userId) => {
    mockState.calls.push(`cancel:${userId}`);
    return mockState.cancelResult;
  },
}));

import { DELETE } from "../route";

beforeEach(() => {
  mockState.user = { id: "u1" };
  mockState.authError = null;
  mockState.cancelResult = { ok: true, canceled: true };
  mockState.deleteUserError = null;
  mockState.calls = [];
});

describe("DELETE /api/account/delete", () => {
  it("ends the subscription before deleting the account", async () => {
    const res = await DELETE();

    expect(res.status).toBe(200);
    expect(mockState.calls).toEqual(["cancel:u1", "deleteUser:u1"]);
  });

  it("aborts the deletion when the subscription can't be ended", async () => {
    mockState.cancelResult = { ok: false, error: "stripe" };

    const res = await DELETE();
    const body = await res.json();

    expect(res.status).toBe(502);
    expect(body.error).toBe("subscription_cancel_failed");
    // The account must survive — deleted-but-still-billed is the failure mode
    // this whole ordering exists to prevent.
    expect(mockState.calls).toEqual(["cancel:u1"]);
  });

  it("still deletes an account that never had a subscription", async () => {
    mockState.cancelResult = { ok: true, canceled: false };

    const res = await DELETE();

    expect(res.status).toBe(200);
    expect(mockState.calls).toEqual(["cancel:u1", "deleteUser:u1"]);
  });

  it("touches nothing when the caller isn't signed in", async () => {
    mockState.user = null;
    mockState.authError = { message: "no session" };

    const res = await DELETE();

    expect(res.status).toBe(401);
    expect(mockState.calls).toEqual([]);
  });
});
