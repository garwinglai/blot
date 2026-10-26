import { describe, it, expect, vi, beforeEach } from "vitest";
import { PHASE_STATE_KEY, PHASE_STATUSES, getPhaseState } from "../../phaseState";

// What buildCohortCreatives will pretend happened this run.
const buildResult = { value: {} };
const buildCalls = [];
const messages = [];

vi.mock("../buildCohortCreatives", () => ({
  buildCohortCreatives: async (args) => {
    buildCalls.push(args);
    return typeof buildResult.value === "function" ? buildResult.value(args) : buildResult.value;
  },
}));

vi.mock("../../tools/generateRemainingCreatives", () => ({
  insertCompletionMessage: async (args) => { messages.push(args); },
}));

// logEvent writes through a service-role client; keep tests off the network.
vi.mock("@/lib/utils/eventLog", () => ({ logEvent: async () => {} }));

const { runGeneration } = await import("../runGeneration");

const complete = (i) => ({
  ad_index: i,
  angle: { label: `A${i}` },
  asset_id: `asset-${i}`,
  cta: "SHOP_NOW",
  copy: { primary_texts: [{ text: "hi" }], headlines: [{ text: "h" }] },
});
const open = (i) => ({ ad_index: i, angle: { label: `A${i}` } });

function makeDb({ status = PHASE_STATUSES.GENERATING, creatives = [], phase = {}, plan = { id: "p1" } } = {}) {
  const row = { creatives, locked_state: { [PHASE_STATE_KEY]: { status, ...phase } } };
  const supabase = {
    from(table) {
      if (table === "creative_cohort_drafts") {
        return {
          select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: async () => ({ data: row }) }) }) }),
          upsert: async (next) => {
            row.creatives = next.creatives;
            row.locked_state = next.locked_state;
            return { error: null };
          },
        };
      }
      if (table === "campaign_plans") {
        return { select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: async () => ({ data: plan }) }) }) }) };
      }
      throw new Error(`unexpected table ${table}`);
    },
  };
  return { supabase, row, phase: () => getPhaseState(row.locked_state) };
}

const run = (db) => runGeneration({ supabase: db.supabase, userId: "u1", planId: "p1" });
const ago = (ms) => new Date(Date.now() - ms).toISOString();

beforeEach(() => {
  buildCalls.length = 0;
  messages.length = 0;
  buildResult.value = { filled: 0, requested: 0, failedAds: [] };
});

describe("runGeneration — only acts on real, unowned work", () => {
  it("does nothing for a draft that isn't generating", async () => {
    const db = makeDb({ status: PHASE_STATUSES.READY_FOR_EDIT, creatives: [open(0)] });
    expect(await run(db)).toEqual({ status: "idle" });
    expect(buildCalls).toHaveLength(0);
  });

  it("defers to a live owner instead of building alongside it", async () => {
    const db = makeDb({
      creatives: [open(0)],
      phase: { generation_lease: { owner_id: "someone", heartbeat_at: ago(2_000) } },
    });
    expect(await run(db)).toEqual({ status: "held" });
    expect(buildCalls).toHaveLength(0);
  });

  it("releases the lease when the build throws, so the draft isn't wedged", async () => {
    const db = makeDb({ creatives: [open(0)] });
    buildResult.value = () => { throw new Error("fal exploded"); };
    await expect(run(db)).rejects.toThrow("fal exploded");
    expect(db.phase().generation_lease).toBeNull();
  });
});

describe("runGeneration — settling", () => {
  it("finishes the build and announces when every ad landed", async () => {
    const db = makeDb({ creatives: [open(0)] });
    buildResult.value = () => {
      db.row.creatives = [complete(0)];
      return { filled: 1, requested: 1, failedAds: [] };
    };
    expect(await run(db)).toMatchObject({ status: "done", filled: 1 });
    expect(db.phase().status).toBe(PHASE_STATUSES.READY_FOR_EDIT);
    expect(messages).toHaveLength(1);
    expect(db.phase().generation_lease).toBeNull();
  });

  // A cohort bigger than one function invocation is normal. Staying in
  // `generating` is what lets the next run pick up the rest — this is the
  // mechanism that removes the 300s ceiling as a correctness problem.
  it("stays generating and asks for another pass when ads remain", async () => {
    const db = makeDb({ creatives: [open(0), open(1)] });
    buildResult.value = () => {
      db.row.creatives = [complete(0), open(1)];
      return { filled: 1, requested: 2, failedAds: [] };
    };
    const res = await run(db);
    expect(res).toMatchObject({ status: "incomplete", incomplete: true, remaining: 1 });
    expect(db.phase().status).toBe(PHASE_STATUSES.GENERATING);
    // Nothing announced yet — the build isn't over.
    expect(messages).toHaveLength(0);
    // And the lease is free so the next pass can take it.
    expect(db.phase().generation_lease).toBeNull();
  });

  it("resets the barren counter after a run that built something", async () => {
    const db = makeDb({ creatives: [open(0), open(1)], phase: { barren_attempts: 2 } });
    buildResult.value = () => {
      db.row.creatives = [complete(0), open(1)];
      return { filled: 1, requested: 2, failedAds: [] };
    };
    await run(db);
    expect(db.phase().barren_attempts).toBe(0);
  });

  it("counts a run that built nothing", async () => {
    const db = makeDb({ creatives: [open(0)] });
    buildResult.value = { filled: 0, requested: 1, failedAds: [] };
    await run(db);
    expect(db.phase().barren_attempts).toBe(1);
  });

  // Never loop forever: a build that cannot make progress has to end in a state
  // the user can act on, which is the same requirement that a dead build fails.
  it("gives up and unlocks the draft once the retries are spent", async () => {
    const db = makeDb({ creatives: [open(0)], phase: { barren_attempts: 3 } });
    expect(await run(db)).toEqual({ status: "exhausted" });
    expect(db.phase().status).toBe(PHASE_STATUSES.DISCUSSING);
    expect(db.phase().barren_attempts).toBe(0);
    expect(messages).toHaveLength(1);
    expect(buildCalls).toHaveLength(0);
  });

  it("gives up to ready_for_edit when some ads did land", async () => {
    const db = makeDb({ creatives: [complete(0), open(1)], phase: { barren_attempts: 3 } });
    expect(await run(db)).toEqual({ status: "exhausted" });
    expect(db.phase().status).toBe(PHASE_STATUSES.READY_FOR_EDIT);
  });

  it("settles rather than retrying when credits ran out", async () => {
    const db = makeDb({ creatives: [open(0), open(1)] });
    buildResult.value = { filled: 0, requested: 2, outOfCredits: true, failedAds: [] };
    expect(await run(db)).toMatchObject({ status: "done" });
    expect(db.phase().status).toBe(PHASE_STATUSES.READY_FOR_EDIT);
    expect(messages[0]).toMatchObject({ outOfCredits: true });
  });
});

describe("runGeneration — Stop and takeover", () => {
  it("announces a Stop without touching the status the cancel route chose", async () => {
    const db = makeDb({ creatives: [complete(0), open(1)] });
    buildResult.value = { filled: 1, requested: 2, canceled: true, abortReason: "canceled" };
    expect(await run(db)).toMatchObject({ status: "canceled", filled: 1 });
    // The cancel route owns the settled status; runGeneration must not overwrite it.
    expect(db.phase().status).toBe(PHASE_STATUSES.GENERATING);
    expect(messages[0]).toMatchObject({ canceled: true });
  });

  // A preempted run is not a failed one: someone else is mid-flight and will
  // settle. Announcing here would post a completion message over a live build.
  it("stays silent when it was preempted", async () => {
    const db = makeDb({ creatives: [open(0)] });
    buildResult.value = { filled: 0, requested: 1, abortReason: "lost_lease" };
    expect(await run(db)).toEqual({ status: "preempted" });
    expect(messages).toHaveLength(0);
    expect(db.phase().status).toBe(PHASE_STATUSES.GENERATING);
  });
});

describe("runGeneration — wiring", () => {
  it("hands the build a liveness gate and a bind guard", async () => {
    const db = makeDb({ creatives: [open(0)] });
    await run(db);
    expect(typeof buildCalls[0].shouldContinue).toBe("function");
    expect(typeof buildCalls[0].canBind).toBe("function");
  });
});

describe("no ad starts that cannot finish in this invocation (pre-launch audit 2026-10-11)", () => {
  it("stops starting ads past the invocation's last start, hands over, and posts no Stop message", async () => {
    const db = makeDb({ creatives: [complete(0), open(1), open(2)] });
    buildResult.value = async ({ shouldContinue }) => {
      const cont = await shouldContinue();
      return { filled: 0, canceled: !cont.ok, abortReason: cont.reason };
    };
    const out = await runGeneration({ supabase: db.supabase, userId: "u1", planId: "p1", startedAt: Date.now() - 120000 });
    expect(out).toMatchObject({ status: "incomplete", incomplete: true, reason: "out_of_time" });
    expect(messages).toHaveLength(0);
    expect(db.phase().status).toBe(PHASE_STATUSES.GENERATING);
  });
});
