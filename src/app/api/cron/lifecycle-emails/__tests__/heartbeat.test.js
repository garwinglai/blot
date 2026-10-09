import { describe, it, expect, vi, beforeEach } from "vitest";

// The heartbeat is how the health page tells "ran, nothing to do" from "dead" and "failed".
// This route used to pass fields recordCronRun ignores, so every run logged as healthy.
const recordCronRun = vi.fn(async () => {});
vi.mock("@/services/cron/heartbeat", () => ({ recordCronRun: (a) => recordCronRun(a) }));
vi.mock("@/services/database/admin", () => ({ createAdminClient: () => ({}) }));
vi.mock("@/lib/utils/cronAuth", () => ({ isAuthorizedCron: () => true }));
const findDueAccounts = vi.fn();
vi.mock("@/services/activation/findDueAccounts", () => ({ findDueAccounts: (...a) => findDueAccounts(...a) }));
vi.mock("@/services/activation/runActivation", () => ({ runActivation: async () => ({ status: "failed", error: "boom" }) }));
const sendTrialEndedEmails = vi.fn();
vi.mock("@/services/trialEnded/sendTrialEndedEmails", () => ({ sendTrialEndedEmails: (...a) => sendTrialEndedEmails(...a) }));

const { GET } = await import("../route");
const call = () => GET(new Request("https://blot.dev/api/cron/lifecycle-emails"));

beforeEach(() => { recordCronRun.mockClear(); sendTrialEndedEmails.mockResolvedValue({ sent: [] }); });

describe("lifecycle-emails heartbeat", () => {
  it("an idle run is named and idle", async () => {
    findDueAccounts.mockResolvedValue([]);
    await call();
    expect(recordCronRun.mock.calls[0][0]).toMatchObject({ name: "lifecycle-emails", idle: true, errors: [] });
  });
  it("a sweep that cannot start is recorded as failed", async () => {
    findDueAccounts.mockRejectedValue(new Error("db down"));
    await call();
    expect(recordCronRun.mock.calls[0][0]).toMatchObject({ name: "lifecycle-emails", ok: false, errors: ["db down"] });
  });
  it("a failed send and a failed trial sweep are both errors", async () => {
    findDueAccounts.mockResolvedValue([{ userId: "u1" }]);
    sendTrialEndedEmails.mockRejectedValue(new Error("resend down"));
    await call();
    const run = recordCronRun.mock.calls[0][0];
    expect(run.name).toBe("lifecycle-emails");
    expect(run.errors).toHaveLength(2);
    expect(run.errors[0]).toBe("trial-ended sweep: resend down");
  });
});
