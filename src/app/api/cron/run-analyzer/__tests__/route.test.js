import { describe, it, expect, vi, beforeEach } from "vitest";

// ── Mock the admin client BEFORE importing the route ────────────────────
const mockState = {
  campaignsError: null,
  campaigns: [],
};

vi.mock("@/services/database/admin", () => ({
  createAdminClient: () => ({
    from: (table) => {
      const builder = {
        _filters: {},
        select: function () { return this; },
        eq:     function () { return this; },
        not:    function () { return this; },
        order:  function () { return this; },
        limit:  function () { return this; },
        or:     function () { return this; },
        insert: function () { return { select: () => ({ single: async () => ({ data: { id: "notif-1" }, error: null }) }) }; },
        maybeSingle: async function () { return { data: null }; },
        then:   undefined,
      };
      builder.then = (resolve) => {
        if (table === "campaigns") {
          return resolve({ data: mockState.campaigns, error: mockState.campaignsError });
        }
        return resolve({ data: [], error: null });
      };
      return builder;
    },
  }),
}));

// Stub the heavy services — they're tested elsewhere.
vi.mock("@/services/analysis/runCampaignSnapshot", () => ({
  runCampaignSnapshot: vi.fn(async () => ({ skipped: true, skip_reason: "stub" })),
}));
vi.mock("@/services/analysis/runAnalysisPasses", () => ({
  runAnalysisPasses: vi.fn(async () => ({ results: [], halted: false, halt_pass: null, summary: { healthy: 0, flagged: 0, halt: 0 } })),
}));
vi.mock("@/services/analysis/runAnalystLlm", () => ({
  runAnalystLlm: vi.fn(async () => ({ declined: true, decline_reason: "stub" })),
}));
vi.mock("@/services/analysis/validateAnalystOutput", () => ({
  validateAnalystOutput: vi.fn(() => ({ valid: false, surfaced: false, output: null, confidence: 0, reasons: [] })),
}));
vi.mock("@/services/analysis/writeAdOutcome", () => ({
  writeAdOutcome: vi.fn(async () => null),
}));

import { GET } from "../route";

beforeEach(() => {
  mockState.campaignsError = null;
  mockState.campaigns = [];
  process.env.CRON_SECRET = "test-secret";
});

function buildRequest(token = "test-secret") {
  return { headers: { get: () => `Bearer ${token}` } };
}

describe("run-analyzer cron — auth", () => {
  it("rejects unauthorized requests", async () => {
    const res = await GET({ headers: { get: () => "Bearer wrong" } });
    expect(res.status).toBe(401);
  });
});

describe("run-analyzer cron — campaign query failure", () => {
  it("returns 500 with detail when campaigns query errors", async () => {
    mockState.campaignsError = { message: "connection refused" };
    const res = await GET(buildRequest());
    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body.error).toMatch(/load campaigns/i);
    expect(body.detail).toMatch(/connection refused/);
  });

  it("returns 200 with processed=0 when no campaigns to analyze", async () => {
    mockState.campaigns = [];
    const res = await GET(buildRequest());
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.processed).toBe(0);
    expect(body.errors).toEqual([]);
  });
});
