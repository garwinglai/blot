import { describe, it, expect, beforeEach, vi } from "vitest";
import {
  shouldSurfaceRecommendation,
  renewOrCreateNotification,
  buildNotificationType,
} from "../shouldSurfaceRecommendation";

// Minimal fake Supabase admin client — chainable filters returning { data }.
function makeAdmin({ dismissals = [], unread = [], insertResult = { id: "n_new" } } = {}) {
  const state = { updates: [], inserts: [] };

  const chain = (table) => {
    let rows = [];
    if (table === "decision_log") rows = dismissals;
    if (table === "notifications") rows = unread;
    const builder = {
      _filters: [],
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      order: vi.fn().mockReturnThis(),
      limit: vi.fn(function () { return Promise.resolve({ data: rows }); }),
      single: vi.fn(() => Promise.resolve({ data: insertResult })),
    };
    // For notifications.update(...).eq(...)
    builder.update = vi.fn((payload) => {
      state.updates.push({ table, payload });
      return {
        eq: vi.fn(() => Promise.resolve({ data: null, error: null })),
      };
    });
    // For notifications.insert(...).select(...).single()
    builder.insert = vi.fn((payload) => {
      state.inserts.push({ table, payload });
      return {
        select: vi.fn(() => ({
          single: vi.fn(() => Promise.resolve({ data: insertResult })),
        })),
      };
    });
    return builder;
  };

  return {
    from: vi.fn((table) => chain(table)),
    _state: state,
  };
}

describe("buildNotificationType", () => {
  it("encodes action + entity into a stable key", () => {
    expect(buildNotificationType("scale", "adset", "12345")).toBe("recommend_scale:adset:12345");
    expect(buildNotificationType("revert", "campaign", "999")).toBe("recommend_revert:campaign:999");
  });
});

describe("shouldSurfaceRecommendation", () => {
  const base = { userId: "u1", actionType: "scale", entityType: "adset", entityId: "as_1", campaignId: "c_1" };

  it("returns shouldNotify:false when required params are missing", async () => {
    const admin = makeAdmin();
    const result = await shouldSurfaceRecommendation(admin, { ...base, userId: null });
    expect(result.shouldNotify).toBe(false);
    expect(result.suppressReason).toBe("missing_params");
  });

  it("returns notify+email when no dismissals and no unread duplicates", async () => {
    const admin = makeAdmin({ dismissals: [], unread: [] });
    const result = await shouldSurfaceRecommendation(admin, base);
    expect(result.shouldNotify).toBe(true);
    expect(result.shouldEmail).toBe(true);
  });

  it("suppresses when an entity-scoped snooze is still active", async () => {
    const future = new Date(Date.now() + 86400 * 1000).toISOString();
    const admin = makeAdmin({
      dismissals: [{
        id: "d1",
        params: { snooze_until: future, scope: "entity", snoozed_action_type: "scale", snoozed_entity_id: "as_1" },
        created_at: new Date().toISOString(),
      }],
    });
    const result = await shouldSurfaceRecommendation(admin, base);
    expect(result.shouldNotify).toBe(false);
    expect(result.suppressReason).toBe("snoozed");
  });

  it("ignores entity-scoped snooze for a different entity", async () => {
    const future = new Date(Date.now() + 86400 * 1000).toISOString();
    const admin = makeAdmin({
      dismissals: [{
        id: "d1",
        params: { snooze_until: future, scope: "entity", snoozed_action_type: "scale", snoozed_entity_id: "different_entity" },
        created_at: new Date().toISOString(),
      }],
    });
    const result = await shouldSurfaceRecommendation(admin, base);
    expect(result.shouldNotify).toBe(true);
    expect(result.shouldEmail).toBe(true);
  });

  it("respects action_type_all snooze across entities", async () => {
    const future = new Date(Date.now() + 86400 * 1000).toISOString();
    const admin = makeAdmin({
      dismissals: [{
        id: "d1",
        params: { snooze_until: future, scope: "action_type_all", snoozed_action_type: "scale" },
        created_at: new Date().toISOString(),
      }],
    });
    const result = await shouldSurfaceRecommendation(admin, { ...base, entityId: "any_other_entity" });
    expect(result.shouldNotify).toBe(false);
  });

  it("ignores action_type_all snooze for a different action_type", async () => {
    const future = new Date(Date.now() + 86400 * 1000).toISOString();
    const admin = makeAdmin({
      dismissals: [{
        id: "d1",
        params: { snooze_until: future, scope: "action_type_all", snoozed_action_type: "revert" },
        created_at: new Date().toISOString(),
      }],
    });
    const result = await shouldSurfaceRecommendation(admin, base);
    expect(result.shouldNotify).toBe(true);
  });

  it("ignores expired snoozes", async () => {
    const past = new Date(Date.now() - 86400 * 1000).toISOString();
    const admin = makeAdmin({
      dismissals: [{
        id: "d1",
        params: { snooze_until: past, scope: "action_type_all", snoozed_action_type: "scale" },
        created_at: new Date().toISOString(),
      }],
    });
    const result = await shouldSurfaceRecommendation(admin, base);
    expect(result.shouldNotify).toBe(true);
  });

  it("returns existingNotificationId + shouldEmail:false when an unread duplicate exists", async () => {
    const admin = makeAdmin({ unread: [{ id: "notif_existing" }] });
    const result = await shouldSurfaceRecommendation(admin, base);
    expect(result.shouldNotify).toBe(true);
    expect(result.shouldEmail).toBe(false);
    expect(result.existingNotificationId).toBe("notif_existing");
    expect(result.suppressReason).toBe("unread_duplicate");
  });
});

describe("renewOrCreateNotification", () => {
  const base = {
    userId: "u1", campaignId: "c_1", conversationId: null,
    actionType: "scale", entityType: "adset", entityId: "as_1",
    title: "Ready to scale", body: "ROAS held for 4 days",
  };

  it("returns suppressed with reason when gate says no", async () => {
    const future = new Date(Date.now() + 86400 * 1000).toISOString();
    const admin = makeAdmin({
      dismissals: [{
        id: "d1",
        params: { snooze_until: future, scope: "action_type_all", snoozed_action_type: "scale" },
        created_at: new Date().toISOString(),
      }],
    });
    const result = await renewOrCreateNotification(admin, base);
    expect(result.action).toBe("suppressed");
    expect(result.reason).toBe("snoozed");
    expect(result.shouldEmail).toBe(false);
  });

  it("renews existing unread notification without emailing", async () => {
    const admin = makeAdmin({ unread: [{ id: "notif_existing" }] });
    const result = await renewOrCreateNotification(admin, base);
    expect(result.action).toBe("renewed");
    expect(result.id).toBe("notif_existing");
    expect(result.shouldEmail).toBe(false);
    expect(admin._state.updates).toHaveLength(1);
    expect(admin._state.updates[0].table).toBe("notifications");
    expect(admin._state.updates[0].payload.body).toBe("ROAS held for 4 days");
  });

  it("inserts new notification when none exist and signals email", async () => {
    const admin = makeAdmin({ dismissals: [], unread: [], insertResult: { id: "notif_new" } });
    const result = await renewOrCreateNotification(admin, base);
    expect(result.action).toBe("created");
    expect(result.id).toBe("notif_new");
    expect(result.shouldEmail).toBe(true);
    expect(admin._state.inserts).toHaveLength(1);
    expect(admin._state.inserts[0].payload.type).toBe("recommend_scale:adset:as_1");
  });
});
