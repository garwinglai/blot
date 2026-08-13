import { describe, it, expect, vi, beforeEach } from "vitest";

const requireAdmin = vi.fn();
const grantAdminCredits = vi.fn();

vi.mock("@/lib/admin/requireAdmin", () => ({ requireAdmin }));
vi.mock("@/lib/billing/adminGrant", () => ({ grantAdminCredits }));

const { POST } = await import("../route");

const req = (body) => ({ json: async () => body });

beforeEach(() => {
  requireAdmin.mockReset();
  grantAdminCredits.mockReset();
  requireAdmin.mockResolvedValue({ user: { email: "team@blot.dev" }, error: null, status: 200 });
  grantAdminCredits.mockResolvedValue({ ok: true, balance: 6000 });
});

describe("POST /api/admin/credits", () => {
  // Middleware skips /api/, so this gate is the only thing in front of a
  // service-role credit mint. If this test ever fails, anyone can grant credits.
  it("refuses a signed-out caller and never touches credits", async () => {
    requireAdmin.mockResolvedValue({ user: null, error: "Unauthorized", status: 401 });
    const res = await POST(req({ userId: "u1", credits: 999999 }));
    expect(res.status).toBe(401);
    expect(grantAdminCredits).not.toHaveBeenCalled();
  });

  it("refuses a signed-in non-admin and never touches credits", async () => {
    requireAdmin.mockResolvedValue({ user: null, error: "Not found", status: 404 });
    const res = await POST(req({ userId: "u1", credits: 999999 }));
    expect(res.status).toBe(404);
    expect(grantAdminCredits).not.toHaveBeenCalled();
  });

  it("grants for an admin and attributes it to them", async () => {
    const res = await POST(req({ userId: "u1", credits: 5000, note: "demo" }));
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({ ok: true, balance: 6000 });
    expect(grantAdminCredits).toHaveBeenCalledWith({
      userId: "u1",
      credits: 5000,
      note: "demo",
      grantedBy: "team@blot.dev",
    });
  });

  it("coerces the number the form sends as a string", async () => {
    await POST(req({ userId: "u1", credits: " 5000 " }));
    expect(grantAdminCredits.mock.calls[0][0].credits).toBe(5000);
  });

  it("passes a rejected amount through as a 400", async () => {
    grantAdminCredits.mockResolvedValue({ ok: false, error: "Enter a number of credits." });
    const res = await POST(req({ userId: "u1", credits: "abc" }));
    expect(res.status).toBe(400);
  });

  // Removal runs through the SAME admin gate as a grant. It is the destructive
  // direction, so a regression that let it past auth matters more, not less.
  it("refuses a non-admin trying to REMOVE credits", async () => {
    requireAdmin.mockResolvedValue({ user: null, error: "Not found", status: 404 });
    const res = await POST(req({ userId: "u1", credits: -5000 }));
    expect(res.status).toBe(404);
    expect(grantAdminCredits).not.toHaveBeenCalled();
  });

  it("passes a removal through and attributes it", async () => {
    grantAdminCredits.mockResolvedValue({ ok: true, balance: 0, applied: -5000, requested: -5000 });
    const res = await POST(req({ userId: "u1", credits: -5000, note: "wrong account" }));
    expect(res.status).toBe(200);
    expect(grantAdminCredits).toHaveBeenCalledWith({
      userId: "u1",
      credits: -5000,
      note: "wrong account",
      grantedBy: "team@blot.dev",
    });
  });

  // A removal larger than the balance is clamped, so the response must report
  // what MOVED, not what was asked for — otherwise the UI tells the admin it
  // took 9,000 when it took 5,000.
  it("reports what actually moved, not what was requested", async () => {
    grantAdminCredits.mockResolvedValue({ ok: true, balance: 0, applied: -5000, requested: -9000 });
    const res = await POST(req({ userId: "u1", credits: -9000 }));
    await expect(res.json()).resolves.toEqual({
      ok: true,
      balance: 0,
      applied: -5000,
      requested: -9000,
    });
  });

  it("handles a malformed body without throwing", async () => {
    const res = await POST({
      json: async () => {
        throw new Error("bad json");
      },
    });
    expect(res.status).toBe(400);
    expect(grantAdminCredits).not.toHaveBeenCalled();
  });
});
