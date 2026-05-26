import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// Mock auth + supabase BEFORE importing the route.
const mockState = {
  user: { id: "user-1" },
  authError: null,
  // Plan-ownership: when set, the plans lookup returns this row.
  plan: { id: "11111111-1111-1111-1111-111111111111" },
  planError: null,
  draft: null,
  draftError: null,
  upsertResult: { data: null, error: null },
  deleteError: null,
  patchUpdateResult: { data: null, error: null },
};

const VALID_PLAN_ID = "11111111-1111-1111-1111-111111111111";

vi.mock("@/lib/utils/withAuth", () => ({
  getAuthUser: async () => ({
    user: mockState.user,
    error: mockState.authError,
    supabase: {
      from(table) {
        if (table === "campaign_plans") {
          return {
            select: () => ({
              eq: () => ({
                eq: () => ({
                  maybeSingle: async () => ({ data: mockState.plan, error: mockState.planError }),
                }),
              }),
            }),
          };
        }
        if (table === "creative_cohort_drafts") {
          return {
            select: () => ({
              eq: () => ({
                eq: () => ({
                  maybeSingle: async () => ({ data: mockState.draft, error: mockState.draftError }),
                }),
              }),
            }),
            upsert: () => ({
              select: () => ({
                single: async () => mockState.upsertResult,
              }),
            }),
            update: () => ({
              eq: () => ({
                select: () => ({
                  single: async () => mockState.patchUpdateResult,
                }),
              }),
            }),
            delete: () => ({
              eq: () => ({
                eq: async () => ({ error: mockState.deleteError }),
              }),
            }),
          };
        }
        return null;
      },
    },
  }),
}));

import { GET, PUT, DELETE } from "../[planId]/route";
import { PATCH } from "../[planId]/rows/[adIndex]/route";

function makeReq(method = "GET", body = null) {
  const init = { method };
  if (body) {
    init.headers = { "Content-Type": "application/json" };
    init.body = JSON.stringify(body);
  }
  return new Request(`http://localhost/api/cohort-drafts/${VALID_PLAN_ID}`, init);
}

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  mockState.user = { id: "user-1" };
  mockState.authError = null;
  mockState.plan = { id: VALID_PLAN_ID };
  mockState.planError = null;
  mockState.draft = null;
  mockState.draftError = null;
  mockState.upsertResult = {
    data: { id: "d1", plan_id: VALID_PLAN_ID, user_id: "user-1", creatives: [], locked_state: {} },
    error: null,
  };
  mockState.deleteError = null;
  mockState.patchUpdateResult = {
    data: { id: "d1", plan_id: VALID_PLAN_ID, user_id: "user-1", creatives: [], locked_state: {} },
    error: null,
  };
});

afterEach(() => {
  vi.restoreAllMocks();
});

// ── GET ───────────────────────────────────────────────────────────────────

describe("GET /api/cohort-drafts/[planId]", () => {
  it("returns 401 when unauthenticated", async () => {
    mockState.user = null;
    mockState.authError = "unauth";
    const res = await GET(makeReq(), { params: Promise.resolve({ planId: VALID_PLAN_ID }) });
    expect(res.status).toBe(401);
  });

  it("returns 400 for invalid plan_id", async () => {
    const res = await GET(makeReq(), { params: Promise.resolve({ planId: "not-uuid" }) });
    expect(res.status).toBe(400);
  });

  it("returns { draft: null } when no draft exists", async () => {
    mockState.draft = null;
    const res = await GET(makeReq(), { params: Promise.resolve({ planId: VALID_PLAN_ID }) });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.draft).toBeNull();
  });

  it("returns existing draft", async () => {
    mockState.draft = {
      id: "d1", plan_id: VALID_PLAN_ID, user_id: "user-1",
      creatives: [{ ad_index: 0, ad_set_role: "cold", status: "empty" }],
      locked_state: {},
      created_at: "2026-05-22", updated_at: "2026-05-22",
    };
    const res = await GET(makeReq(), { params: Promise.resolve({ planId: VALID_PLAN_ID }) });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.draft.id).toBe("d1");
    expect(body.draft.creatives).toHaveLength(1);
  });
});

// ── PUT ───────────────────────────────────────────────────────────────────

describe("PUT /api/cohort-drafts/[planId]", () => {
  it("returns 401 when unauthenticated", async () => {
    mockState.user = null;
    mockState.authError = "unauth";
    const res = await PUT(makeReq("PUT", { creatives: [] }), { params: Promise.resolve({ planId: VALID_PLAN_ID }) });
    expect(res.status).toBe(401);
  });

  it("returns 400 for invalid plan_id", async () => {
    const res = await PUT(makeReq("PUT", { creatives: [] }), { params: Promise.resolve({ planId: "not-uuid" }) });
    expect(res.status).toBe(400);
  });

  it("returns 404 when plan does not belong to user", async () => {
    mockState.plan = null;
    const res = await PUT(makeReq("PUT", { creatives: [] }), { params: Promise.resolve({ planId: VALID_PLAN_ID }) });
    expect(res.status).toBe(404);
  });

  it("returns 400 when creatives is missing or not an array", async () => {
    const res = await PUT(makeReq("PUT", {}), { params: Promise.resolve({ planId: VALID_PLAN_ID }) });
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toMatch(/array/);
  });

  it("returns 400 for invalid creative shape", async () => {
    const res = await PUT(
      makeReq("PUT", { creatives: [{ ad_index: "0" /* should be number */ }] }),
      { params: Promise.resolve({ planId: VALID_PLAN_ID }) },
    );
    expect(res.status).toBe(400);
  });

  it("saves a valid draft and returns it", async () => {
    const creatives = [{ ad_index: 0, ad_set_role: "cold" }];
    const res = await PUT(
      makeReq("PUT", { creatives, locked_state: { "0": { angle: true } } }),
      { params: Promise.resolve({ planId: VALID_PLAN_ID }) },
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.draft).toBeDefined();
    expect(body.draft.plan_id).toBe(VALID_PLAN_ID);
  });
});

// ── DELETE ────────────────────────────────────────────────────────────────

describe("DELETE /api/cohort-drafts/[planId]", () => {
  it("returns 401 when unauthenticated", async () => {
    mockState.user = null;
    mockState.authError = "unauth";
    const res = await DELETE(makeReq("DELETE"), { params: Promise.resolve({ planId: VALID_PLAN_ID }) });
    expect(res.status).toBe(401);
  });

  it("returns { deleted: true } on success", async () => {
    const res = await DELETE(makeReq("DELETE"), { params: Promise.resolve({ planId: VALID_PLAN_ID }) });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.deleted).toBe(true);
  });

  it("returns 500 on DB error", async () => {
    mockState.deleteError = { message: "rls violation" };
    const res = await DELETE(makeReq("DELETE"), { params: Promise.resolve({ planId: VALID_PLAN_ID }) });
    expect(res.status).toBe(500);
  });
});

// ── PATCH /rows/:adIndex ──────────────────────────────────────────────────

describe("PATCH /api/cohort-drafts/[planId]/rows/[adIndex]", () => {
  function patchReq(body) {
    return new Request(
      `http://localhost/api/cohort-drafts/${VALID_PLAN_ID}/rows/0`,
      { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) },
    );
  }

  it("returns 401 when unauthenticated", async () => {
    mockState.user = null;
    mockState.authError = "unauth";
    const res = await PATCH(patchReq({ row_key: "landing_url", value: "https://example.com" }), {
      params: Promise.resolve({ planId: VALID_PLAN_ID, adIndex: "0" }),
    });
    expect(res.status).toBe(401);
  });

  it("returns 400 for invalid plan_id", async () => {
    const res = await PATCH(patchReq({ row_key: "landing_url", value: "https://example.com" }), {
      params: Promise.resolve({ planId: "not-uuid", adIndex: "0" }),
    });
    expect(res.status).toBe(400);
  });

  it("returns 400 for invalid ad_index", async () => {
    const res = await PATCH(patchReq({ row_key: "landing_url", value: "https://example.com" }), {
      params: Promise.resolve({ planId: VALID_PLAN_ID, adIndex: "abc" }),
    });
    expect(res.status).toBe(400);
  });

  it("returns 400 for invalid row_key", async () => {
    const res = await PATCH(patchReq({ row_key: "not_a_row", value: "x" }), {
      params: Promise.resolve({ planId: VALID_PLAN_ID, adIndex: "0" }),
    });
    expect(res.status).toBe(400);
  });

  it("returns 404 when draft does not exist", async () => {
    mockState.draft = null;
    const res = await PATCH(patchReq({ row_key: "landing_url", value: "https://example.com" }), {
      params: Promise.resolve({ planId: VALID_PLAN_ID, adIndex: "0" }),
    });
    expect(res.status).toBe(404);
  });

  it("returns 404 when ad_index is not in the draft", async () => {
    mockState.draft = {
      id: "d1", plan_id: VALID_PLAN_ID, user_id: "user-1",
      creatives: [{ ad_index: 5, ad_set_role: "cold" }],
      locked_state: {},
    };
    const res = await PATCH(patchReq({ row_key: "landing_url", value: "https://example.com" }), {
      params: Promise.resolve({ planId: VALID_PLAN_ID, adIndex: "0" }),
    });
    expect(res.status).toBe(404);
  });

  it("updates a row and returns the updated draft", async () => {
    mockState.draft = {
      id: "d1", plan_id: VALID_PLAN_ID, user_id: "user-1",
      creatives: [{ ad_index: 0, ad_set_role: "cold" }],
      locked_state: {},
    };
    mockState.patchUpdateResult = {
      data: {
        id: "d1", plan_id: VALID_PLAN_ID, user_id: "user-1",
        creatives: [{ ad_index: 0, ad_set_role: "cold", landing_url: "https://updated.example.com", status: "in_progress" }],
        locked_state: {},
      },
      error: null,
    };
    const res = await PATCH(patchReq({ row_key: "landing_url", value: "https://updated.example.com" }), {
      params: Promise.resolve({ planId: VALID_PLAN_ID, adIndex: "0" }),
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.draft.creatives[0].landing_url).toBe("https://updated.example.com");
  });
});
