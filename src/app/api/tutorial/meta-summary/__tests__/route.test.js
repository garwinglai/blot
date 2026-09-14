import { describe, it, expect, vi, beforeEach } from "vitest";

/**
 * ⚠️ What is guarded here is a claim about somebody's account. This route feeds
 * one sentence in the welcome tutorial — "No pixel detected on that account. Set
 * up your Meta pixel for accurate tracking." — and getting it wrong tells an
 * owner who has just connected a working pixel to go and do it again, in the
 * first ten minutes they spend with the product. There is no error and nothing
 * in the logs; the walkthrough is simply confidently wrong about their setup.
 */

const mockState = {
  integration: null,
  error: null,
  rows: [],
  campaigns: [],
};

vi.mock("@/lib/utils/getMetaIntegration", () => ({
  getMetaIntegration: async () => {
    // Supabase's builder is chainable AND thenable — every `.eq()` returns
    // something you can keep filtering on or await. The route filters three
    // times and awaits, so one self-returning chain covers it.
    const chain = {
      select: () => chain,
      eq: () => chain,
      then: (resolve) => resolve({ data: mockState.rows, error: null }),
    };
    return {
      user: mockState.integration ? { id: "u1" } : null,
      integration: mockState.integration,
      supabase: { from: () => chain },
      error: mockState.error,
      status: mockState.error ? 400 : 200,
    };
  },
}));

vi.mock("@/services/meta", () => ({
  getCampaigns: async () => mockState.campaigns,
}));

const { GET } = await import("../route");

const ROW = (pixelName) => ({
  ad_account_id: "act_1",
  access_token: "tok",
  metadata: pixelName ? { pixel_name: pixelName } : {},
});

beforeEach(() => {
  mockState.integration = ROW(null);
  mockState.error = null;
  mockState.rows = [];
  mockState.campaigns = [];
});

const body = async () => (await GET()).json();

describe("the pixel the welcome tutorial reports", () => {
  it("names the pixel on the row it read", async () => {
    mockState.integration = ROW("Blot Prod Pixel");
    expect((await body()).pixelName).toBe("Blot Prod Pixel");
  });

  /**
   * ⚠️ The row read and the row holding the pixel are routinely different.
   * getMetaIntegration takes `integrations[0]` from an unordered query, while
   * select-pixel writes the pixel to whichever row's ad account actually owns
   * it — so on a connection with more than one ad account, reading only the
   * first row reports "no pixel" over a pixel that is plainly connected.
   */
  it("finds a pixel saved on another ad account's row", async () => {
    mockState.integration = ROW(null);
    mockState.rows = [{ metadata: {} }, { metadata: { pixel_name: "Blot Prod Pixel" } }];
    expect((await body()).pixelName).toBe("Blot Prod Pixel");
  });

  /** The row's own pixel wins, so the ordinary single-account case is untouched. */
  it("prefers the pixel on the row it read", async () => {
    mockState.integration = ROW("Mine");
    mockState.rows = [{ metadata: { pixel_name: "Somebody else's" } }];
    expect((await body()).pixelName).toBe("Mine");
  });

  /** Genuinely no pixel anywhere is still reported as none. */
  it("reports no pixel when there is none", async () => {
    mockState.rows = [{ metadata: {} }];
    const data = await body();
    expect(data.pixelName).toBeNull();
    // ⚠️ And connected stays true. That is what lets the step tell "we asked and
    // there is none" apart from "we have not asked yet" — see the pixel line in
    // TutorialStepBlock, which says nothing at all until this is true.
    expect(data.connected).toBe(true);
  });

  /**
   * ⚠️ A disconnected read must not read as "no pixel". `connected: false` is
   * what the step checks before making any claim, so this shape is the
   * difference between silence and an accusation.
   */
  it("claims nothing when Meta is not connected", async () => {
    mockState.error = "Meta integration not found.";
    mockState.integration = null;
    const data = await body();
    expect(data.connected).toBe(false);
    expect(data.pixelName).toBeNull();
  });
});
