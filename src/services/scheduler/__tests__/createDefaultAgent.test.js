/**
 * The agent Blot makes with every plan.
 *
 * Two of these are the whole feature. The row must land PAUSED and carrying the marker
 * `resumeAutoPaused` looks for, or the agent either fires on a campaign that never launched or
 * never comes on at all. And a second call must not make a second agent, because a rebuilt plan
 * reaches this again and two agents mean two reports every morning and two charges for them.
 */
import { describe, it, expect } from "vitest";
import { createDefaultAgent } from "../createDefaultAgent";
import { AUTO_PAUSED_REASON, DEFAULT_AGENT_HOUR } from "@/lib/scheduler/agentDefaults";

/**
 * A supabase stub that records the insert and can pretend an agent already exists. The filters
 * matter on the read (it must look for THIS campaign, owned by THIS user), so they are captured.
 */
function client({ existing = [], insertError = null, readError = null } = {}) {
  const calls = { inserted: null, readFilters: null };
  return {
    calls,
    from: () => {
      const filters = {};
      const chain = {
        select: () => chain,
        eq: (col, val) => { filters[col] = val; return chain; },
        limit: () => {
          calls.readFilters = { ...filters };
          return Promise.resolve({ data: existing, error: readError });
        },
        insert: (row) => {
          calls.inserted = row;
          return {
            select: () => ({
              single: () => Promise.resolve({
                data: insertError ? null : { id: "sched-1", ...row },
                error: insertError,
              }),
            }),
          };
        },
      };
      return chain;
    },
  };
}

const args = { userId: "u1", campaignEntityId: "c1", timezone: "America/Los_Angeles" };

describe("createDefaultAgent", () => {
  it("creates the agent switched OFF, marked so that going live turns it on", async () => {
    const supabase = client();
    const out = await createDefaultAgent({ supabase, ...args });

    expect(out.created).toBe(true);
    const row = supabase.calls.inserted;
    // ⚠️ The three fields that make this safe on a campaign that has never launched.
    expect(row.is_active).toBe(false);
    expect(row.paused_reason).toBe(AUTO_PAUSED_REASON);
    // The only column the sweep queries. A value here would fire on an unlaunched campaign.
    expect(row.next_run_at).toBeNull();
  });

  it("schedules the 8am daily report the owner asked for, in their own zone", async () => {
    const supabase = client();
    await createDefaultAgent({ supabase, ...args });
    expect(supabase.calls.inserted).toMatchObject({
      cadence: "daily",
      hour: DEFAULT_AGENT_HOUR,
      minute: 0,
      timezone: "America/Los_Angeles",
      notify_in_app: true,
      notify_email: true,
    });
    expect(DEFAULT_AGENT_HOUR).toBe(8);
  });

  it("makes only one agent per campaign, however often a plan is rebuilt", async () => {
    const supabase = client({ existing: [{ id: "already-there" }] });
    const out = await createDefaultAgent({ supabase, ...args });
    expect(out).toEqual({ created: false, reason: "already_exists" });
    expect(supabase.calls.inserted).toBeNull();
    // Scoped to this owner AND this campaign: a global "any schedule exists" check would
    // give every campaign after the first no agent at all.
    expect(supabase.calls.readFilters).toEqual({ user_id: "u1", campaign_entity_id: "c1" });
  });

  it("falls back to UTC rather than storing a zone it cannot verify", async () => {
    for (const timezone of [null, "", "Mars/Olympus_Mons", 42]) {
      const supabase = client();
      await createDefaultAgent({ supabase, ...args, timezone });
      expect(supabase.calls.inserted.timezone).toBe("UTC");
    }
  });

  it("never throws, because the plan is already saved by the time it runs", async () => {
    // A scheduler failure costing an expensive plan is the one outcome worth ruling out.
    await expect(createDefaultAgent({ supabase: client({ insertError: { message: "boom" } }), ...args }))
      .resolves.toEqual({ created: false, reason: "boom" });
    await expect(createDefaultAgent({ supabase: client({ readError: { message: "read down" } }), ...args }))
      .resolves.toEqual({ created: false, reason: "read down" });
    await expect(createDefaultAgent({ supabase: { from: () => { throw new Error("thrown"); } }, ...args }))
      .resolves.toEqual({ created: false, reason: "thrown" });
    await expect(createDefaultAgent({ supabase: client(), userId: null, campaignEntityId: "c1" }))
      .resolves.toEqual({ created: false, reason: "missing_args" });
  });
});
