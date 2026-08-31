import { describe, it, expect, vi, beforeEach } from "vitest";

/**
 * The guard that keeps "Log in with Google" from signing a stranger up.
 *
 * Every case here is about ONE question: is this row safe to delete? The answer
 * has to be yes only for an account the request it is running inside just
 * created, and no for everything else — because "no" costs a stranger one extra
 * form, and a wrong "yes" costs a real customer their account.
 */

const credits = { row: null, error: null };
const deleteUser = vi.fn();

vi.mock("@/services/database/admin", () => ({
  createAdminClient: () => ({
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({ data: credits.row, error: credits.error }),
        }),
      }),
    }),
    auth: { admin: { deleteUser } },
  }),
}));

const { rejectNewOAuthLogin } = await import("../rejectNewOAuthLogin");

const signOut = vi.fn();
const supabase = { auth: { signOut } };
const freshUser = (over = {}) => ({
  id: "u1",
  created_at: new Date().toISOString(),
  ...over,
});

beforeEach(() => {
  credits.row = null;
  credits.error = null;
  deleteUser.mockReset().mockResolvedValue({});
  signOut.mockReset().mockResolvedValue({});
});

describe("rejectNewOAuthLogin", () => {
  it("refuses and rolls back an account Google just created", async () => {
    expect(await rejectNewOAuthLogin({ supabase, user: freshUser() })).toBe(true);
    expect(signOut).toHaveBeenCalled();
    expect(deleteUser).toHaveBeenCalledWith("u1");
  });

  /**
   * ⚠️ THE CASE THIS WHOLE FILE EXISTS FOR. A returning customer logging in with
   * Google reaches the same code path as a stranger — the only thing telling
   * them apart is that the customer already has a credits row.
   */
  it("lets an existing account through untouched", async () => {
    credits.row = { user_id: "u1" };
    expect(await rejectNewOAuthLogin({ supabase, user: freshUser() })).toBe(false);
    expect(deleteUser).not.toHaveBeenCalled();
    expect(signOut).not.toHaveBeenCalled();
  });

  /**
   * ⚠️ AN OLD ACCOUNT WITH NO CREDITS ROW IS NOT A NEW ACCOUNT. A grant that
   * failed years ago leaves exactly the row shape a stranger has, and the age
   * check is the only thing standing between that customer and a delete.
   */
  it("will not delete an old account whose credit grant never landed", async () => {
    const user = freshUser({ created_at: "2025-01-01T00:00:00.000Z" });
    expect(await rejectNewOAuthLogin({ supabase, user })).toBe(false);
    expect(deleteUser).not.toHaveBeenCalled();
  });

  // Unknown is not "new": a lookup that errored must never authorise a delete.
  it("lets the login through when the credits lookup fails", async () => {
    credits.error = { message: "boom" };
    expect(await rejectNewOAuthLogin({ supabase, user: freshUser() })).toBe(false);
    expect(deleteUser).not.toHaveBeenCalled();
  });

  it("ignores a user with no id or no created_at", async () => {
    expect(await rejectNewOAuthLogin({ supabase, user: null })).toBe(false);
    expect(await rejectNewOAuthLogin({ supabase, user: { id: "u1" } })).toBe(false);
    expect(deleteUser).not.toHaveBeenCalled();
  });

  /**
   * ⚠️ A FAILED DELETE STILL REFUSES THE LOGIN. The stray row costs the user
   * nothing — signing up later still finds no credits row, so they are still
   * granted — but handing them a live session would put them inside the product
   * with no onboarding and no account they ever asked for.
   */
  it("still refuses the login when the delete throws", async () => {
    deleteUser.mockRejectedValue(new Error("nope"));
    expect(await rejectNewOAuthLogin({ supabase, user: freshUser() })).toBe(true);
    expect(signOut).toHaveBeenCalled();
  });
});
