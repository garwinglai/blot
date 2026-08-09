import { describe, it, expect, vi } from "vitest";
import crypto from "crypto";
import { _testExports } from "../route";

const {
  verifySignature,
  handleAdObjectIssue,
  handleAdRejection,
  handleAccountRestriction,
  handleSpendCap,
} = _testExports;

const TEST_SECRET = "test_secret_abc123";

function sign(body, secret = TEST_SECRET) {
  return "sha256=" + crypto.createHmac("sha256", secret).update(body).digest("hex");
}

// ── Signature verification ──

describe("verifySignature", () => {
  it("returns true for valid signature", () => {
    const body = '{"test":"data"}';
    expect(verifySignature(body, sign(body), TEST_SECRET)).toBe(true);
  });

  it("returns false for tampered body", () => {
    const sig = sign('{"test":"data"}');
    expect(verifySignature('{"test":"tampered"}', sig, TEST_SECRET)).toBe(false);
  });

  it("returns false for wrong secret", () => {
    const body = '{"test":"data"}';
    expect(verifySignature(body, sign(body, "wrong"), TEST_SECRET)).toBe(false);
  });

  it("returns false when signature is null", () => {
    expect(verifySignature("body", null, TEST_SECRET)).toBe(false);
  });

  it("returns false when secret is null", () => {
    expect(verifySignature("body", "sha256=abc", null)).toBe(false);
  });

  it("returns false for malformed signature (length mismatch)", () => {
    expect(verifySignature("body", "sha256=short", TEST_SECRET)).toBe(false);
  });
});

// ── Mock Supabase ──

function createMockSupabase(tableData = {}) {
  const inserts = [];
  const updates = [];

  function buildChain(tableName) {
    let filters = {};

    function matchingRows() {
      const rows = tableData[tableName] || [];
      return rows.filter((row) =>
        Object.entries(filters).every(([col, val]) => row[col] === val),
      );
    }

    const chain = {
      select: () => chain,
      eq: (col, val) => { filters[col] = val; return chain; },
      neq: () => chain,
      in: () => chain,
      order: () => chain,
      limit: () => chain,
      maybeSingle: () => Promise.resolve({ data: matchingRows()[0] || null }),
      single: function () { return this.maybeSingle(); },
      // When awaited directly (no single/maybeSingle), return all matches
      then: (resolve) => resolve({ data: matchingRows() }),
      insert: (data) => {
        inserts.push({ table: tableName, data });
        return Promise.resolve({ data: null });
      },
      update: (data) => {
        const updateEntry = { table: tableName, data, filters: {} };
        updates.push(updateEntry);
        return {
          eq: (col, val) => {
            updateEntry.filters[col] = val;
            return Promise.resolve({ data: null });
          },
        };
      },
    };
    return chain;
  }

  return {
    from: (tableName) => buildChain(tableName),
    _inserts: inserts,
    _updates: updates,
  };
}

// ── handleAdObjectIssue (with_issues_ad_objects) ──

describe("handleAdObjectIssue", () => {
  it("routes level AD to the rejection path and carries Meta's reason", async () => {
    const supabase = createMockSupabase({
      generated_ads: [
        { id: "ad-1", user_id: "user-1", experiment_id: "exp-1", meta_ad_id: "12345" },
      ],
      creative_experiments: [{ id: "exp-1", campaign_id: "camp-1" }],
    });

    await handleAdObjectIssue(
      {
        id: "12345",
        level: "AD",
        error_code: "1815869",
        error_summary: "Ad contains misleading claims.",
      },
      "act_999",
      supabase,
    );

    expect(supabase._updates[0].data).toEqual({ status: "rejected" });
    expect(supabase._inserts[0].data.title).toBe("Ad rejected by Meta");
    expect(supabase._inserts[0].data.body).toContain("Ad contains misleading claims.");
  });

  it("falls back to error_message when error_summary is absent", async () => {
    const supabase = createMockSupabase({
      generated_ads: [
        { id: "ad-1", user_id: "user-1", experiment_id: null, meta_ad_id: "12345" },
      ],
    });

    await handleAdObjectIssue(
      { id: "12345", level: "AD", error_message: "Landing page unreachable." },
      "act_999",
      supabase,
    );

    expect(supabase._inserts[0].data.body).toContain("Landing page unreachable.");
  });

  it("notifies account owners for CAMPAIGN level without touching generated_ads", async () => {
    const supabase = createMockSupabase({
      user_integrations: [
        { user_id: "user-1", ad_account_id: "act_999", platform: "meta", is_active: true },
        { user_id: "user-2", ad_account_id: "act_999", platform: "meta", is_active: true },
      ],
    });

    await handleAdObjectIssue(
      { id: "777", level: "CAMPAIGN", error_summary: "Budget below minimum." },
      "act_999",
      supabase,
    );

    expect(supabase._updates).toHaveLength(0);
    expect(supabase._inserts).toHaveLength(2);
    expect(supabase._inserts[0].data.title).toBe("Meta flagged your campaign");
    expect(supabase._inserts[0].data.body).toContain("Budget below minimum.");
  });

  it("labels AD_SET level correctly", async () => {
    const supabase = createMockSupabase({
      user_integrations: [
        { user_id: "user-1", ad_account_id: "act_999", platform: "meta", is_active: true },
      ],
    });

    await handleAdObjectIssue({ id: "888", level: "AD_SET" }, "act_999", supabase);

    expect(supabase._inserts[0].data.title).toBe("Meta flagged your ad set");
  });

  it("does nothing when id is missing", async () => {
    const supabase = createMockSupabase({});
    await handleAdObjectIssue({ level: "AD" }, "act_999", supabase);
    expect(supabase._inserts).toHaveLength(0);
    expect(supabase._updates).toHaveLength(0);
  });
});

// ── handleAdRejection ──

describe("handleAdRejection", () => {
  it("updates status to rejected and creates notification", async () => {
    const supabase = createMockSupabase({
      generated_ads: [
        { id: "ad-1", user_id: "user-1", experiment_id: "exp-1", meta_ad_id: "12345" },
      ],
      creative_experiments: [
        { id: "exp-1", campaign_id: "camp-1" },
      ],
    });

    await handleAdRejection({ ad_id: "12345" }, "act_999", supabase);

    expect(supabase._updates).toHaveLength(1);
    expect(supabase._updates[0].table).toBe("generated_ads");
    expect(supabase._updates[0].data).toEqual({ status: "rejected" });

    expect(supabase._inserts).toHaveLength(1);
    expect(supabase._inserts[0].table).toBe("notifications");
    expect(supabase._inserts[0].data.user_id).toBe("user-1");
    expect(supabase._inserts[0].data.campaign_id).toBe("camp-1");
    expect(supabase._inserts[0].data.type).toBe("meta_webhook");
    expect(supabase._inserts[0].data.title).toBe("Ad rejected by Meta");
  });

  it("sets campaign_id to null when experiment not found", async () => {
    const supabase = createMockSupabase({
      generated_ads: [
        { id: "ad-1", user_id: "user-1", experiment_id: "exp-missing", meta_ad_id: "12345" },
      ],
      creative_experiments: [],
    });

    await handleAdRejection({ ad_id: "12345" }, "act_999", supabase);

    expect(supabase._inserts).toHaveLength(1);
    expect(supabase._inserts[0].data.campaign_id).toBeNull();
  });

  it("does nothing when ad_id is missing from payload", async () => {
    const supabase = createMockSupabase({});
    await handleAdRejection({}, "act_999", supabase);
    expect(supabase._inserts).toHaveLength(0);
    expect(supabase._updates).toHaveLength(0);
  });

  it("does nothing when meta_ad_id not found in DB", async () => {
    const supabase = createMockSupabase({ generated_ads: [] });
    await handleAdRejection({ ad_id: "unknown" }, "act_999", supabase);
    expect(supabase._inserts).toHaveLength(0);
    expect(supabase._updates).toHaveLength(0);
  });
});

// ── handleAccountRestriction ──

describe("handleAccountRestriction", () => {
  it("creates notification for each user on the ad account", async () => {
    const supabase = createMockSupabase({
      user_integrations: [
        { user_id: "user-1", ad_account_id: "act_111", platform: "meta", is_active: true },
        { user_id: "user-2", ad_account_id: "act_111", platform: "meta", is_active: true },
      ],
    });

    await handleAccountRestriction({ account_status: 2 }, "act_111", supabase);

    expect(supabase._inserts).toHaveLength(2);
    expect(supabase._inserts[0].data.title).toBe("Meta ad account restricted");
    expect(supabase._inserts[0].data.type).toBe("meta_webhook");
    expect(supabase._inserts[1].data.user_id).toBe("user-2");
  });

  it("does nothing when no users found", async () => {
    const supabase = createMockSupabase({ user_integrations: [] });
    await handleAccountRestriction({ account_status: 2 }, "act_unknown", supabase);
    expect(supabase._inserts).toHaveLength(0);
  });
});

// ── handleSpendCap ──

describe("handleSpendCap", () => {
  it("creates spend cap notification", async () => {
    const supabase = createMockSupabase({
      user_integrations: [
        { user_id: "user-1", ad_account_id: "act_222", platform: "meta", is_active: true },
      ],
    });

    await handleSpendCap({ spend_cap: 50000 }, "act_222", supabase);

    expect(supabase._inserts).toHaveLength(1);
    expect(supabase._inserts[0].data.title).toBe("Meta spend cap reached");
    expect(supabase._inserts[0].data.type).toBe("meta_webhook");
  });
});
