/**
 * Video jobs — the handle to a clip that is still rendering.
 *
 * ## Why a clip needs a record at all
 *
 * A video takes minutes and Fal's queue depth is not ours to control, so a render regularly
 * outlives the turn that asked for it. `runFalOpQueued` hands such a job back instead of
 * abandoning it, and this is where the handle lives until the sweeper collects it. Drop the
 * handle and we are back to the original bug: Fal renders a clip, bills us, and nobody ever
 * fetches it.
 *
 * ## Where it lives, and why not a table
 *
 * On `conversations.metadata.video_jobs`, the same JSONB the chat drafts use. No schema
 * change (a hard constraint here), the row is already loaded on every turn so Blot can be
 * told "a clip is rendering" for free, and the sweeper finds a job by request_id with a
 * containment query. If video volume ever justifies a real queue table, the shape below is
 * already the row.
 *
 * ⚠️ THE JOB CARRIES ITS OWN RESERVATION. Credits are reserved by the request that submitted
 * the job and refunded by a cron sweep minutes later, in a different process — so the pools
 * they came from have to travel with the handle or the refund cannot find them.
 */

/** One key on the conversation, mirroring CHAT_DRAFTS_KEY. */
export const VIDEO_JOBS_KEY = "video_jobs";
/** Keep the tail. A conversation does not need its whole render history in metadata. */
const MAX_JOBS = 8;

export const JOB_STATUS = {
  RENDERING: "rendering",
  DONE: "done",
  FAILED: "failed",
};

function normalizeJob(raw) {
  const requestId = typeof raw?.request_id === "string" ? raw.request_id : "";
  const slug = typeof raw?.slug === "string" ? raw.slug : "";
  if (!requestId || !slug) return null;
  return {
    request_id: requestId,
    slug,
    op: typeof raw.op === "string" ? raw.op : "reference_reel",
    status: Object.values(JOB_STATUS).includes(raw.status) ? raw.status : JOB_STATUS.RENDERING,
    // What the owner approved, so the collector can finish the ad without re-deriving it:
    // the words to burn, the accent to draw them in, and the shot for the asset's record.
    lines: Array.isArray(raw.lines)
      ? raw.lines.map((l) => String(l || "").trim()).filter(Boolean).slice(0, 3)
      : [],
    text_color: typeof raw.text_color === "string" ? raw.text_color : null,
    prompt: typeof raw.prompt === "string" ? raw.prompt.slice(0, 4000) : null,
    summary: typeof raw.summary === "string" ? raw.summary : null,
    draft_id: typeof raw.draft_id === "string" ? raw.draft_id : null,
    duration_sec: Number.isFinite(Number(raw.duration_sec)) && Number(raw.duration_sec) > 0
      ? Number(raw.duration_sec)
      : null,
    // ⚠️ Required for the refund, which happens outside the submitting request.
    reserved: {
      fromSub: raw?.reserved?.fromSub ?? null,
      fromRollover: raw?.reserved?.fromRollover ?? null,
      reservationId: raw?.reserved?.reservationId ?? null,
    },
    created_at: typeof raw.created_at === "string" ? raw.created_at : null,
    collected_at: typeof raw.collected_at === "string" ? raw.collected_at : null,
    asset_url: typeof raw.asset_url === "string" ? raw.asset_url : null,
    error: typeof raw.error === "string" ? raw.error : null,
  };
}

/** Read the jobs off a conversation row. Always an array. */
export function readVideoJobs(conversation) {
  const raw = conversation?.metadata?.[VIDEO_JOBS_KEY];
  const list = Array.isArray(raw?.jobs) ? raw.jobs : [];
  return list.map(normalizeJob).filter(Boolean);
}

/** Jobs still out at Fal. */
export function renderingJobs(jobs) {
  return (jobs || []).filter((j) => j.status === JOB_STATUS.RENDERING);
}

export function pickVideoJob(jobs, requestId) {
  if (!requestId) return null;
  return (jobs || []).find((j) => j.request_id === requestId) || null;
}

/**
 * Pure merge → { merged, changed }. Keyed on request_id, which Fal owns, so the same job
 * can be updated (rendering → done) without ever duplicating.
 */
export function mergeVideoJobs(existing, incoming) {
  const current = (Array.isArray(existing) ? existing : []).map(normalizeJob).filter(Boolean);
  const next = (Array.isArray(incoming) ? incoming : []).map(normalizeJob).filter(Boolean);
  if (next.length === 0) return { merged: current, changed: false };

  const byId = new Map(current.map((j) => [j.request_id, j]));
  let changed = false;
  for (const job of next) {
    const prev = byId.get(job.request_id);
    // Nothing to write when the status and outcome are already what we hold.
    if (prev && prev.status === job.status && prev.asset_url === job.asset_url) continue;
    byId.set(job.request_id, prev ? { ...prev, ...job, created_at: prev.created_at || job.created_at } : job);
    changed = true;
  }
  if (!changed) return { merged: current, changed: false };
  return { merged: [...byId.values()].slice(-MAX_JOBS), changed: true };
}

/**
 * The rendering jobs as a prompt block — Blot's memory that a clip is already on its way.
 *
 * ⚠️ Without it, "where is my video" gets answered by STARTING ANOTHER ONE. The tool result
 * carrying the handle dies with its turn, exactly like a draft id, so the same remedy applies.
 */
export function renderVideoJobsBlock(jobs) {
  const pending = renderingJobs(jobs);
  if (pending.length === 0) return "";
  return [
    "[CLIPS ALREADY RENDERING]",
    ...pending.map((j) => `- ${j.summary || j.prompt?.slice(0, 90) || "a clip"}`
      + (j.created_at ? ` (started ${j.created_at})` : "")),
    pending.length === 1
      ? "This clip was submitted and is still rendering. It is NOT lost and it is NOT free to redo."
      : "These clips were submitted and are still rendering. They are NOT lost and NOT free to redo.",
    "Tell the user it is still coming and that you will post it when it lands. Do NOT call "
    + "generate_reel again for the same shot — that pays for a second copy of a clip already "
    + "on its way. Only start a new clip if they asked for a DIFFERENT one.",
  ].join("\n");
}

/**
 * Persist jobs onto the conversation.
 *
 * Fresh-read-before-write touching ONLY this key, so a parallel turn's metadata survives —
 * same contract as persistChatDrafts. Returns { persisted }; a caller must treat false as
 * "the handle is not saved", which for a submitted render means telling the user plainly.
 */
export async function persistVideoJobs({ supabase, userId, conversationId, conversation, jobs }) {
  if (!supabase || !userId || !conversationId) return { persisted: false, skipped: "missing_args" };
  const incoming = (Array.isArray(jobs) ? jobs : []).map(normalizeJob).filter(Boolean);
  if (incoming.length === 0) return { persisted: false, skipped: "no_jobs" };

  const { data: row, error: readErr } = await supabase
    .from("conversations")
    .select("metadata")
    .eq("id", conversationId)
    .eq("user_id", userId)
    .maybeSingle();
  if (readErr) {
    console.error("[videoJobs] read before write failed:", readErr.message);
    return { persisted: false, skipped: "read_failed" };
  }

  const metadata = row?.metadata || conversation?.metadata || {};
  const { merged, changed } = mergeVideoJobs(readVideoJobs({ metadata }), incoming);
  if (!changed) return { persisted: true, unchanged: true };

  const next = { ...metadata, [VIDEO_JOBS_KEY]: { jobs: merged } };
  const { error: writeErr } = await supabase
    .from("conversations")
    .update({ metadata: next })
    .eq("id", conversationId)
    .eq("user_id", userId);
  if (writeErr) {
    console.error("[videoJobs] write failed:", writeErr.message);
    return { persisted: false, skipped: "write_failed" };
  }
  // Keep the in-memory row in step so the rest of this turn sees the job too.
  if (conversation) conversation.metadata = next;
  return { persisted: true, jobs: merged };
}
