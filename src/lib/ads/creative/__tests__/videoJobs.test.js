/**
 * The handle to a clip that is still rendering.
 *
 * Two things here decide whether a slow queue costs money. The job has to carry its own
 * RESERVATION, because the refund happens in a cron minutes later and in another process, and
 * has no other way to know which credit pools to give back to. And Blot has to be TOLD a clip
 * is already on its way, or "where is my video" gets answered by starting a second one.
 */

import { describe, it, expect, vi } from "vitest";
import {
  readVideoJobs, renderingJobs, pickVideoJob, mergeVideoJobs, renderVideoJobsBlock,
  persistVideoJobs, VIDEO_JOBS_KEY, JOB_STATUS,
} from "../videoJobs";

const job = (over = {}) => ({
  request_id: "req_1",
  slug: "fal-ai/kling-video/o1/reference-to-video",
  op: "reference_reel",
  status: JOB_STATUS.RENDERING,
  lines: ["Reusable. Washable.", "Shop NomoHaus"],
  text_color: "#C4552F",
  prompt: "In a laundry room a hand lowers the pad into the open drum.",
  summary: "Ellie Pad into the drum",
  draft_id: "d1",
  duration_sec: 5,
  reserved: { fromSub: 560, fromRollover: 0, reservationId: "res_1" },
  created_at: "2026-08-12T20:00:00.000Z",
  ...over,
});
const convo = (jobs) => ({ metadata: { [VIDEO_JOBS_KEY]: { jobs } } });

describe("reading jobs", () => {
  it("reads what was written", () => {
    const [j] = readVideoJobs(convo([job()]));
    expect(j.request_id).toBe("req_1");
    expect(j.lines).toEqual(["Reusable. Washable.", "Shop NomoHaus"]);
  });

  it("is an empty array for a conversation with none", () => {
    expect(readVideoJobs({})).toEqual([]);
    expect(readVideoJobs(null)).toEqual([]);
    expect(readVideoJobs({ metadata: { [VIDEO_JOBS_KEY]: {} } })).toEqual([]);
  });

  it("drops a job with no request id, since nothing could collect it", () => {
    expect(readVideoJobs(convo([{ slug: "x" }, job()]))).toHaveLength(1);
  });

  /**
   * ⚠️ THE REFUND DEPENDS ON THIS SURVIVING A ROUND TRIP. Any key dropped by the normalizer is
   * gone by the time the sweeper runs — the same trap that lost a video draft's duration once.
   */
  it("keeps the reservation, which the refund cannot work without", () => {
    const [j] = readVideoJobs(convo([job()]));
    expect(j.reserved).toEqual({ fromSub: 560, fromRollover: 0, reservationId: "res_1" });
  });

  it("defaults a missing reservation to nulls rather than undefined", () => {
    const [j] = readVideoJobs(convo([job({ reserved: undefined })]));
    expect(j.reserved).toEqual({ fromSub: null, fromRollover: null, reservationId: null });
  });

  it("separates the ones still out at Fal", () => {
    const jobs = readVideoJobs(convo([job(), job({ request_id: "req_2", status: JOB_STATUS.DONE })]));
    expect(renderingJobs(jobs).map((j) => j.request_id)).toEqual(["req_1"]);
    expect(pickVideoJob(jobs, "req_2").status).toBe(JOB_STATUS.DONE);
    expect(pickVideoJob(jobs, "nope")).toBeNull();
  });
});

describe("merging", () => {
  it("updates a job in place rather than duplicating it", () => {
    const { merged, changed } = mergeVideoJobs([job()], [job({ status: JOB_STATUS.DONE, asset_url: "https://x/c.mp4" })]);
    expect(changed).toBe(true);
    expect(merged).toHaveLength(1);
    expect(merged[0].status).toBe(JOB_STATUS.DONE);
  });

  it("reports no change when the outcome is already what we hold", () => {
    expect(mergeVideoJobs([job()], [job()]).changed).toBe(false);
  });

  it("keeps the original start time when a job is updated", () => {
    const { merged } = mergeVideoJobs([job()], [job({ status: JOB_STATUS.DONE, created_at: "2026-09-09T00:00:00.000Z" })]);
    expect(merged[0].created_at).toBe("2026-08-12T20:00:00.000Z");
  });

  it("keeps distinct renders apart", () => {
    const { merged } = mergeVideoJobs([job()], [job({ request_id: "req_2" })]);
    expect(merged).toHaveLength(2);
  });
});

describe("telling Blot a clip is already coming", () => {
  it("is empty when nothing is rendering", () => {
    expect(renderVideoJobsBlock([])).toBe("");
    expect(renderVideoJobsBlock([job({ status: JOB_STATUS.DONE })])).toBe("");
  });

  /**
   * ⚠️ Without this, the tool result carrying the handle dies with its turn and the next
   * "where's my video" starts a SECOND paid render of the same shot.
   */
  it("forbids paying for the same clip twice", () => {
    const block = renderVideoJobsBlock([job()]);
    expect(block).toMatch(/still rendering/i);
    expect(block).toMatch(/Do NOT call generate_reel again for the same shot/);
    expect(block).toMatch(/NOT lost/);
  });

  it("still allows a genuinely different clip", () => {
    expect(renderVideoJobsBlock([job()])).toMatch(/DIFFERENT one/);
  });

  it("names the shot in words, not by request id", () => {
    const block = renderVideoJobsBlock([job()]);
    expect(block).toContain("Ellie Pad into the drum");
    expect(block).not.toContain("req_1");
  });
});

describe("persisting", () => {
  function client({ metadata = {}, readErr = null, writeErr = null } = {}) {
    const update = vi.fn(() => ({ eq: () => ({ eq: async () => ({ error: writeErr }) }) }));
    return {
      update,
      from: () => ({
        select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: async () => ({ data: readErr ? null : { metadata }, error: readErr }) }) }) }),
        update,
      }),
    };
  }
  const args = (c, over = {}) => ({
    supabase: c, userId: "u1", conversationId: "c1", jobs: [job()], ...over,
  });

  it("writes the job under its own key", async () => {
    const c = client();
    const out = await persistVideoJobs(args(c));
    expect(out.persisted).toBe(true);
    expect(c.update.mock.calls[0][0].metadata[VIDEO_JOBS_KEY].jobs).toHaveLength(1);
  });

  // ⚠️ Same contract as the drafts: a parallel turn's metadata must survive this write.
  it("preserves other metadata keys", async () => {
    const c = client({ metadata: { intake_state: { step: "budget" }, campaign_id: "camp_1" } });
    await persistVideoJobs(args(c));
    const written = c.update.mock.calls[0][0].metadata;
    expect(written.intake_state).toEqual({ step: "budget" });
    expect(written.campaign_id).toBe("camp_1");
  });

  it("updates the in-memory row so the rest of the turn sees the job", async () => {
    const conversation = { metadata: {} };
    await persistVideoJobs(args(client(), { conversation }));
    expect(readVideoJobs(conversation)).toHaveLength(1);
  });

  /**
   * ⚠️ A FAILED WRITE MUST BE VISIBLE. The caller has just submitted a paid render; if the
   * handle did not save, it has to say so rather than promise a clip that nothing will collect.
   */
  it("reports a failed read or write without throwing", async () => {
    expect((await persistVideoJobs(args(client({ readErr: new Error("nope") })))).persisted).toBe(false);
    expect((await persistVideoJobs(args(client({ writeErr: new Error("nope") })))).persisted).toBe(false);
  });

  it("skips cleanly without auth or jobs", async () => {
    const c = client();
    expect((await persistVideoJobs(args(c, { jobs: [] }))).persisted).toBe(false);
    expect((await persistVideoJobs(args(c, { userId: null }))).persisted).toBe(false);
  });
});
