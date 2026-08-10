import { describe, it, expect, vi, beforeEach } from "vitest";
import { PHASE_STATE_KEY, PHASE_STATUSES } from "@/lib/ai/agents/blot/creativePhase/phaseState";

const VALID_PLAN_ID = "11111111-1111-1111-1111-111111111111";

const mockState = {
  user: { id: "user-1" },
  authError: null,
  plan: { id: VALID_PLAN_ID },
  draft: null,
  upsertError: null,
};

// What the route wrote back, so we can assert on the persisted phase_state
// rather than only the response body.
let written = null;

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
                eq: () => ({ maybeSingle: async () => ({ data: mockState.plan, error: null }) }),
              }),
            }),
          };
        }
        if (table === "creative_cohort_drafts") {
          return {
            select: () => ({
              eq: () => ({
                eq: () => ({ maybeSingle: async () => ({ data: mockState.draft, error: null }) }),
              }),
            }),
            upsert: async (row) => {
              written = row;
              return { error: mockState.upsertError };
            },
          };
        }
        return null;
      },
    },
  }),
}));

const { POST } = await import("../[planId]/cancel-generation/route");

const call = (planId = VALID_PLAN_ID) => POST(null, { params: Promise.resolve({ planId }) });
const phaseOf = () => written?.locked_state?.[PHASE_STATE_KEY];

// A creative that deriveStatus() calls "complete" — angle + asset + cta + copy.
const completeCreative = (adIndex) => ({
  ad_index: adIndex,
  angle: { label: "Automation" },
  asset_id: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
  cta: "SHOP_NOW",
  copy: { primary_texts: [{ text: "Ads that run themselves" }], headlines: [{ text: "Blot" }] },
});

const generatingDraft = (creatives) => ({
  creatives,
  locked_state: { [PHASE_STATE_KEY]: { status: PHASE_STATUSES.GENERATING } },
});

beforeEach(() => {
  written = null;
  mockState.user = { id: "user-1" };
  mockState.authError = null;
  mockState.plan = { id: VALID_PLAN_ID };
  mockState.draft = null;
  mockState.upsertError = null;
});

describe("POST /api/cohort-drafts/:planId/cancel-generation", () => {
  it("401s without a session", async () => {
    mockState.user = null;
    mockState.authError = new Error("no session");
    expect((await call()).status).toBe(401);
  });

  it("400s on a non-uuid plan id", async () => {
    expect((await call("manual-1776316951405")).status).toBe(400);
  });

  it("404s on a plan the user doesn't own", async () => {
    mockState.plan = null;
    expect((await call()).status).toBe(404);
  });

  it("is a no-op when the batch isn't generating", async () => {
    mockState.draft = {
      creatives: [],
      locked_state: { [PHASE_STATE_KEY]: { status: PHASE_STATUSES.READY_FOR_EDIT } },
    };
    const body = await (await call()).json();
    expect(body).toMatchObject({ ok: true, canceled: false, already_settled: true });
    // Nothing written — a click that races the batch finishing must not
    // drag a settled draft back into an earlier status.
    expect(written).toBeNull();
  });

  it("stamps canceled_at so the running build sees the stop", async () => {
    mockState.draft = generatingDraft([{ ad_index: 0, angle: { label: "Pain" } }]);
    await call();
    expect(typeof phaseOf().canceled_at).toBe("string");
  });

  it("falls back to discussing when nothing was built", async () => {
    mockState.draft = generatingDraft([
      { ad_index: 0, angle: { label: "Pain" } },
      { ad_index: 1, angle: { label: "Automation" } },
    ]);
    const body = await (await call()).json();
    expect(body).toMatchObject({ canceled: true, built: 0, status: PHASE_STATUSES.DISCUSSING });
    expect(phaseOf().status).toBe(PHASE_STATUSES.DISCUSSING);
  });

  it("lands on ready_for_edit when at least one ad finished, so the work stays reachable", async () => {
    mockState.draft = generatingDraft([
      completeCreative(0),
      { ad_index: 1, angle: { label: "Automation" } },
    ]);
    const body = await (await call()).json();
    expect(body).toMatchObject({ canceled: true, built: 1, status: PHASE_STATUSES.READY_FOR_EDIT });
    expect(phaseOf().status).toBe(PHASE_STATUSES.READY_FOR_EDIT);
  });

  it("keeps the ads that already landed", async () => {
    mockState.draft = generatingDraft([completeCreative(0), { ad_index: 1, angle: { label: "X" } }]);
    await call();
    expect(written.creatives).toHaveLength(2);
    expect(written.creatives[0].asset_id).toBe("aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa");
  });

  it("preserves the rest of phase_state so Blot can resume the conversation", async () => {
    mockState.draft = {
      creatives: [],
      locked_state: {
        [PHASE_STATE_KEY]: {
          status: PHASE_STATUSES.GENERATING,
          proposed_plan: { ad_count: 3 },
          confirmed_counts: { ad_count: 3, angle_count: 3 },
        },
        0: { angle: true },
      },
    };
    await call();
    expect(phaseOf().proposed_plan).toEqual({ ad_count: 3 });
    expect(phaseOf().confirmed_counts).toEqual({ ad_count: 3, angle_count: 3 });
    // Per-ad lock booleans live alongside phase_state and must survive.
    expect(written.locked_state[0]).toEqual({ angle: true });
  });
});
