import { describe, it, expect } from "vitest";
import { findCampaignPlan } from "../findCampaignPlan";

const UUID = "bd5153b5-bc80-4fad-864b-5d60a4db8717";
const META_ID = "120249882053350214";
const PLAN = { id: "dfd0827f-f39b-4fcf-8190-59e02c954492", status: "pushed" };

/**
 * A supabase stand-in that records every filter it was asked for, so a test can
 * assert which columns were consulted as well as what came back. `rows` maps
 * "table.field=value" to the row that lookup should find.
 */
function fakeSupabase(rows) {
  const queries = [];
  return {
    queries,
    from(table) {
      const filters = {};
      const builder = {
        select: () => builder,
        order: () => builder,
        limit: () => builder,
        eq(field, value) {
          filters[field] = value;
          return builder;
        },
        async maybeSingle() {
          const key = Object.entries(filters)
            .filter(([f]) => f !== "user_id")
            .map(([f, v]) => `${table}.${f}=${v}`)
            .join("&");
          queries.push(key);
          return { data: rows[key] ?? null, error: null };
        },
      };
      return builder;
    },
  };
}

describe("findCampaignPlan", () => {
  it("finds a draft's plan by the Blot UUID", async () => {
    const sb = fakeSupabase({ [`campaign_plans.campaign_entity_id=${UUID}`]: PLAN });
    const { plan } = await findCampaignPlan(sb, "u1", UUID);
    expect(plan).toEqual(PLAN);
  });

  /**
   * ⚠️ THE BUG. The Meta path filtered campaign_plans.campaign_id, which the
   * push route does not set — across the whole table that column is null on
   * every row, including every pushed plan. So a lookup by Meta id could not
   * return a plan, ever, for anybody, and it failed as `{ plan: null }`: a
   * perfectly ordinary answer for a Meta-imported campaign with no plan. The
   * campaign page's Plan tab, its creatives and ad sets tabs, and the "View
   * plan" button in its footer all quietly showed nothing on every campaign
   * Blot ever built, with nothing logged and nothing thrown.
   */
  it("finds a pushed plan by the Meta id, through the campaigns row", async () => {
    const sb = fakeSupabase({
      // campaign_plans.campaign_id is deliberately absent — that is production.
      [`campaigns.meta_campaign_id=${META_ID}`]: { id: UUID },
      [`campaign_plans.campaign_entity_id=${UUID}`]: PLAN,
    });
    const { plan } = await findCampaignPlan(sb, "u1", META_ID);
    expect(plan).toEqual(PLAN);
    expect(sb.queries).toContain(`campaigns.meta_campaign_id=${META_ID}`);
  });

  // A row that does carry the direct link is answered in one query, without the
  // hop through campaigns.
  it("prefers a direct campaign_id link when one exists", async () => {
    const sb = fakeSupabase({ [`campaign_plans.campaign_id=${META_ID}`]: PLAN });
    const { plan } = await findCampaignPlan(sb, "u1", META_ID);
    expect(plan).toEqual(PLAN);
    expect(sb.queries).not.toContain(`campaigns.meta_campaign_id=${META_ID}`);
  });

  // A Meta-imported campaign genuinely has no plan, and that has to stay a
  // clean null rather than becoming an error now that there are two hops.
  it("returns null when the campaign really has no plan", async () => {
    const sb = fakeSupabase({ [`campaigns.meta_campaign_id=${META_ID}`]: { id: UUID } });
    expect((await findCampaignPlan(sb, "u1", META_ID)).plan).toBeNull();
  });

  it("returns null when the Meta id matches no campaign of this user's", async () => {
    const sb = fakeSupabase({});
    expect((await findCampaignPlan(sb, "u1", META_ID)).plan).toBeNull();
  });

  it("never queries without an id", async () => {
    const sb = fakeSupabase({});
    expect((await findCampaignPlan(sb, "u1", null)).plan).toBeNull();
    expect(sb.queries).toHaveLength(0);
  });

  // Every lookup is scoped to the caller, so one user's Meta id can never
  // resolve to another user's plan.
  it("scopes every query to the user", async () => {
    const sb = fakeSupabase({
      [`campaigns.meta_campaign_id=${META_ID}`]: { id: UUID },
      [`campaign_plans.campaign_entity_id=${UUID}`]: PLAN,
    });
    let seen = 0;
    const wrapped = {
      from(table) {
        const b = sb.from(table);
        const eq = b.eq;
        b.eq = (f, v) => {
          if (f === "user_id") {
            seen += 1;
            expect(v).toBe("u1");
          }
          return eq(f, v);
        };
        return b;
      },
    };
    await findCampaignPlan(wrapped, "u1", META_ID);
    expect(seen).toBe(3);
  });
});
