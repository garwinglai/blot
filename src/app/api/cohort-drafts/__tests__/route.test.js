import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// Mock auth + supabase BEFORE importing the route. The store is real (draftStore over
// fakeDraftDb); only the plan-ownership lookup is stubbed.
const mockState = {
  user: { id: "user-1" },
  authError: null,
  // Plan-ownership: when set, the plans lookup returns this row.
  plan: { id: "11111111-1111-1111-1111-111111111111" },
  planError: null,
  draft: null,
  failOn: null,
  launched: [],
};

const VALID_PLAN_ID = "11111111-1111-1111-1111-111111111111";
let db = null;

vi.mock("@/lib/utils/withAuth", () => ({
  getAuthUser: async () => {
    db = fakeDraftDb({
      drafts: mockState.draft ? [{ plan_id: VALID_PLAN_ID, user_id: "user-1", ...mockState.draft }] : [],
      failOn: mockState.failOn,
      launched: mockState.launched,
      other: (table) => {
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
        return null;
      },
    });
    return { user: mockState.user, error: mockState.authError, supabase: db };
  },
}));

const { fakeDraftDb } = await import("@/lib/ads/cohortDraft/__tests__/fakeDraftDb");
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
  mockState.failOn = null;
  mockState.launched = [];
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
      creatives: [{ ad_index: 0, ad_set_role: "cold", status: "empty" }],
      locked_state: {},
    };
    const res = await GET(makeReq(), { params: Promise.resolve({ planId: VALID_PLAN_ID }) });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.draft.plan_id).toBe(VALID_PLAN_ID);
    expect(body.draft.creatives).toHaveLength(1);
    // Each ad's own row id travels with it, so the launch can record which version ran.
    expect(Object.keys(body.draft.creative_ids)).toEqual(["0"]);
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
    expect(db.ads(VALID_PLAN_ID)).toEqual([expect.objectContaining({ ad_index: 0, ad_set_role: "cold" })]);
    expect(db.session(VALID_PLAN_ID).locked_state).toEqual({ "0": { angle: true } });
  });

  // An ad that ran is what Meta showed; rewriting it here would credit new words with old spend.
  it("refuses with 409 to change an ad that is live on Meta", async () => {
    mockState.draft = { creatives: [{ ad_index: 0, ad_set_role: "cold" }] };
    mockState.launched = [0];
    const res = await PUT(
      makeReq("PUT", { creatives: [{ ad_index: 0, ad_set_role: "retargeting" }] }),
      { params: Promise.resolve({ planId: VALID_PLAN_ID }) },
    );
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe("creative_launched");
    expect(db.ads(VALID_PLAN_ID)[0].ad_set_role).toBe("cold");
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
    mockState.failOn = { table: "creative_cohort_drafts", kind: "delete", message: "rls violation" };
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
    mockState.draft = { creatives: [{ ad_index: 5, ad_set_role: "cold" }], locked_state: {} };
    const res = await PATCH(patchReq({ row_key: "landing_url", value: "https://example.com" }), {
      params: Promise.resolve({ planId: VALID_PLAN_ID, adIndex: "0" }),
    });
    expect(res.status).toBe(404);
  });

  it("updates a row and returns the updated draft", async () => {
    mockState.draft = { creatives: [{ ad_index: 0, ad_set_role: "cold" }, { ad_index: 1, ad_set_role: "cold" }], locked_state: {} };
    const res = await PATCH(patchReq({ row_key: "landing_url", value: "https://updated.example.com" }), {
      params: Promise.resolve({ planId: VALID_PLAN_ID, adIndex: "0" }),
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.draft.creatives[0].landing_url).toBe("https://updated.example.com");
    // Only the edited ad is written.
    expect(db.writes.filter((w) => w.table === "ad_creatives")).toEqual([{ table: "ad_creatives", kind: "update" }]);
  });
});
