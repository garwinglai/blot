/**
 * freeToolStore — the ONE place `free_tool_runs` is read from and written to.
 *
 * The table has RLS on with zero policies, so it is unreachable except with the
 * secret key. That makes this module the entire access-control surface for the
 * free tools: if a caller can get a row out of here, the check that they were
 * allowed to happened here or it did not happen at all. Same discipline as
 * lib/onboarding/leadStore.js, for the same reason.
 *
 * ⚠️ THERE IS EXACTLY ONE LOOKUP THAT RETURNS A ROW, AND IT IS BY TOKEN HASH.
 * `findByEmail` does not exist and must not be added. The cap check below takes
 * an email and returns a BOOLEAN, never a row — the difference is the whole
 * security model, because a public endpoint that returns rows by email is a
 * public read of everyone's analyses to anyone who can guess an address.
 *
 * ⚠️ NOTHING HERE SENDS EMAIL OR SPENDS MONEY. It stores and it counts. The
 * routes decide when to spend; this module makes sure they can only ask sensible
 * questions about who has already spent what.
 */

import { createAdminClient } from "@/services/database/admin";
import { deletePageShots, FREE_TOOL_SHOTS_BUCKET } from "@/services/analysis/onDemand/pageShots";
import { hostOf } from "@/lib/utils/webUrl";
import { hashVerifyToken, mintVerifyToken, VERIFY_TTL_MS } from "./verifyToken";

/** The three tools. A `tool` value outside this set never reaches the database. */
export const TOOLS = ["landing_page", "ad", "campaign"];

/**
 * How long a stored analysis stays readable.
 *
 * ⚠️ THIS PRUNES `result`, NOT THE ROW. The row is the email list and the cap;
 * deleting it would silently reset "once per tool" every night and quietly hand
 * the same person another free analysis forever. The result is the only part with
 * real weight (3-8KB of findings), and 30 days is how long the link in their
 * emailed report needs to keep working.
 */
export const RESULT_TTL_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * How long one business's identity read stands in for another.
 *
 * ⚠️ NOT A CACHE TTL, A JUDGEMENT ABOUT BUSINESSES — the same one leadStore's
 * REUSE_WINDOW_MS makes about pages. What a company sells does not change in a
 * week, and someone running all three tools on the same domain should be crawled
 * once, not three times. Keyed on the bare host, so www and a trailing slash do
 * not buy a second crawl.
 */
export const IDENTITY_REUSE_MS = 7 * 24 * 60 * 60 * 1000;

function db() {
  return createAdminClient();
}

export function normalizeEmail(email) {
  return String(email || "").trim().toLowerCase();
}

/**
 * Has this address already used this tool.
 *
 * ⚠️ RETURNS A BOOLEAN, NEVER A ROW, AND THAT IS DELIBERATE. This is the one
 * question the product asks by email address, and it is asked from a public
 * endpoint with an attacker-supplied address. Answering with the row would let
 * anyone read the analysis we wrote for anyone else by typing their email.
 *
 * ⚠️ 'pending' DOES NOT COUNT AS USED. Someone who submits and never opens the
 * email has cost us nothing and learned nothing, and locking them out of a tool
 * they never actually got is the most annoying possible failure — it looks
 * exactly like the tool being broken. They can submit again; the old pending row
 * simply expires. Only a run we actually spent money on burns the one free go.
 *
 * ⚠️ BOUNDED COUNT, NOT A SELECT. An unbounded `.select()` truncates at 1000 rows
 * with no error (see reference_postgrest_1000_row_cap), and `head: true` with an
 * exact count asks Postgres for the number so there is nothing to truncate.
 */
export async function hasUsedTool(email, tool) {
  const normalized = normalizeEmail(email);
  if (!normalized || !TOOLS.includes(tool)) return false;

  const { count, error } = await db()
    .from("free_tool_runs")
    .select("id", { count: "exact", head: true })
    .eq("email_normalized", normalized)
    .eq("tool", tool)
    .in("status", ["verified", "done", "failed"]);

  if (error) {
    console.error("[freeToolStore] cap check failed:", error.message);
    // ⚠️ FAIL CLOSED. We could not verify the cap, so we treat it as reached. A
    // visitor is told to try again shortly; the alternative is an uncapped public
    // spend endpoint every time the database has a bad minute.
    return true;
  }
  return (count || 0) > 0;
}

/**
 * Which of the three tools this address has already spent.
 *
 * Same boolean-not-rows rule as above — this returns a list of tool NAMES, which
 * is what the "you've already used this one" screen needs to offer the other two.
 */
export async function toolsUsed(email) {
  const normalized = normalizeEmail(email);
  if (!normalized) return [];

  const { data, error } = await db()
    .from("free_tool_runs")
    .select("tool")
    .eq("email_normalized", normalized)
    .in("status", ["verified", "done", "failed"])
    .limit(50);

  if (error) {
    console.error("[freeToolStore] toolsUsed failed:", error.message);
    return [];
  }
  return [...new Set((data || []).map((r) => r.tool))];
}

/**
 * How many runs this origin has started recently.
 *
 * Same shape and the same fail-closed behavior as countRecentLeads. This is the
 * load-bearing abuse control: the in-memory daily counter in lib/utils/rateLimit
 * is per instance and Fluid Compute runs several, so Postgres is the only place
 * the count is actually shared.
 */
export async function countRecentRuns(ipHash, windowMs) {
  if (!ipHash) return 0;
  const since = new Date(Date.now() - windowMs).toISOString();

  const { count, error } = await db()
    .from("free_tool_runs")
    .select("id", { count: "exact", head: true })
    .eq("ip_hash", ipHash)
    .gte("created_at", since);

  if (error) {
    console.error("[freeToolStore] count failed:", error.message);
    return Number.MAX_SAFE_INTEGER;
  }
  return count || 0;
}

/**
 * Create a pending run and hand back the row PLUS the raw token.
 *
 * ⚠️ THE RAW TOKEN IS RETURNED AND NEVER STORED. This is the only moment it
 * exists in a form anyone can use, and its one destination is the link in the
 * verification email. Do not log it, do not put it in the response body to the
 * browser — the browser has not proved it owns that inbox yet, and handing it
 * over would make the verification step decorative.
 */
export async function createRun({ email, tool, websiteUrl, input = {}, uploadPath = null, ipHash = null }) {
  const normalized = normalizeEmail(email);
  if (!normalized || !TOOLS.includes(tool) || !websiteUrl) return null;

  const token = mintVerifyToken();
  const { data, error } = await db()
    .from("free_tool_runs")
    .insert({
      email: String(email).trim(),
      email_normalized: normalized,
      tool,
      website_url: websiteUrl,
      website_host: hostOf(websiteUrl),
      status: "pending",
      input,
      upload_path: uploadPath,
      verify_token_hash: hashVerifyToken(token),
      ip_hash: ipHash,
      expires_at: new Date(Date.now() + VERIFY_TTL_MS).toISOString(),
      last_sent_at: new Date().toISOString(),
    })
    .select("*")
    .single();

  if (error) {
    console.error("[freeToolStore] create failed:", error.message);
    return null;
  }

  pruneStaleResults();
  return { run: data, token };
}

/** The row this link is for, or null. The only lookup that returns a row. */
export async function getRunByToken(rawToken) {
  if (!rawToken) return null;
  const { data, error } = await db()
    .from("free_tool_runs")
    .select("*")
    .eq("verify_token_hash", hashVerifyToken(rawToken))
    .maybeSingle();

  if (error) {
    console.error("[freeToolStore] read failed:", error.message);
    return null;
  }
  return data || null;
}

/**
 * Claim this run for execution: pending -> verified, exactly once.
 *
 * ⚠️ THE `status = 'pending'` PREDICATE IS THE LOCK, AND IT HAS TO BE IN THE
 * WHERE CLAUSE RATHER THAN AN `if` ABOVE IT. Mail clients prefetch links, and
 * some prefetch them twice; a check in JS between two round trips is exactly the
 * window where both requests read "pending" and both start a paid analysis.
 * Postgres decides, once, and the loser gets null and renders the winner's
 * result instead of buying a second one.
 */
export async function claimRun(rawToken) {
  if (!rawToken) return null;
  const { data, error } = await db()
    .from("free_tool_runs")
    .update({ status: "verified", verified_at: new Date().toISOString(), updated_at: new Date().toISOString() })
    .eq("verify_token_hash", hashVerifyToken(rawToken))
    .eq("status", "pending")
    .gt("expires_at", new Date().toISOString())
    .select("*")
    .maybeSingle();

  if (error) {
    console.error("[freeToolStore] claim failed:", error.message);
    return null;
  }
  return data || null;
}

/** Store the finished analysis. */
export async function finishRun(id, result) {
  if (!id) return null;
  const { data, error } = await db()
    .from("free_tool_runs")
    .update({ status: "done", result, updated_at: new Date().toISOString() })
    .eq("id", id)
    .select("*")
    .maybeSingle();

  if (error) {
    console.error("[freeToolStore] finish failed:", error.message);
    return null;
  }
  return data || null;
}

/**
 * The run died.
 *
 * ⚠️ 'failed' STILL COUNTS AGAINST THE CAP, and that is a deliberate, slightly
 * unkind choice. We spent the money either way, and a status that did not count
 * would be a free retry loop for anyone willing to make the analysis fail. When
 * a failure is genuinely ours the fix is to clear the row by hand, not to leave
 * a hole in the cap that any visitor can drive through.
 */
/**
 * Hand a claimed run back, so its link works again and the cap is untouched.
 *
 * ⚠️ FOR THE VISITOR WHO CLOSED THE TAB, NOT FOR A RUN THAT WENT WRONG. Closing
 * the tab aborts the request, which used to land in `failRun` — and `failed`
 * counts against the cap, so wandering off mid-analysis burned the one free go on
 * that tool and produced nothing to show for it. We charge for a report, and
 * there is no report, so there is nothing to charge for.
 *
 * ⚠️ ONLY FROM 'verified', SO IT CANNOT UNDO A FINISHED RUN. A late abort that
 * arrives after `finishRun` has already written the report must not reopen it and
 * hand out a second free analysis; the status predicate is what makes that
 * impossible rather than merely unlikely.
 */
export async function releaseRun(id) {
  if (!id) return;
  const { error } = await db()
    .from("free_tool_runs")
    .update({ status: "pending", verified_at: null, updated_at: new Date().toISOString() })
    .eq("id", id)
    .eq("status", "verified");

  if (error) console.error("[freeToolStore] release failed:", error.message);
}

export async function failRun(id, reason) {
  if (!id) return null;
  const { error } = await db()
    .from("free_tool_runs")
    .update({
      status: "failed",
      /**
       * ⚠️ `status` BELONGS IN HERE, NOT JUST ON THE ROW. The report renderer
       * reads this JSON, and it used to be written as a bare `{ error }` — no
       * status, no findings. ReportView's error branch tested `result.status &&
       * result.status !== "ok"`, which is false for an absent status, so a failed
       * run fell through to the normal report and crashed on `findings.length`.
       * A failed analysis showed the visitor a Next.js error page instead of the
       * sentence explaining what went wrong.
       */
      result: { status: "failed", error: reason || "unknown", findings: [], working: [] },
      updated_at: new Date().toISOString(),
    })
    .eq("id", id);

  if (error) console.error("[freeToolStore] fail failed:", error.message);
  return null;
}

/**
 * A recent read of the same business — or null.
 *
 * Returns only the identity blob, never the row: this is a cross-visitor lookup
 * by domain, and two different people can legitimately submit the same site.
 * What one of them was told about the business is fine to reuse; what Blot said
 * about their ad is not.
 */
export async function findReusableIdentity(websiteUrl) {
  const host = hostOf(websiteUrl);
  if (!host) return null;
  const since = new Date(Date.now() - IDENTITY_REUSE_MS).toISOString();

  const { data, error } = await db()
    .from("free_tool_runs")
    .select("result, created_at")
    .eq("website_host", host)
    .not("result", "is", null)
    .gte("created_at", since)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error || !data?.result?.business) return null;
  return data.result.business;
}

/**
 * Drop the bulky half of runs older than 30 days. Best effort, never awaited.
 *
 * ⚠️ UPDATE, NOT DELETE. The row is the email list and the cap. See RESULT_TTL_MS.
 *
 * ⚠️ THE BLOBS GO FIRST, AND THE SELECT HAS TO COME BEFORE THE UPDATE. Landing
 * page runs store two rendered screenshots, and their paths live inside the very
 * `result` this is about to null — clear the column first and there is nothing
 * left to find them by, so storage grows forever with nothing pointing at it.
 * This is the half that fails silently, which is why it is written down.
 *
 * ⚠️ BOUNDED. An unbounded select truncates at 1000 rows with no error
 * (reference_postgrest_1000_row_cap), so the limit is explicit and the prune
 * simply catches up on the next write rather than pretending it finished.
 */
export function pruneStaleResults() {
  const cutoff = new Date(Date.now() - RESULT_TTL_MS).toISOString();

  (async () => {
    const { data, error } = await db()
      .from("free_tool_runs")
      .select("id, result, upload_path")
      .lt("created_at", cutoff)
      .not("result", "is", null)
      .limit(200);

    if (error) {
      console.warn("[freeToolStore] prune select failed:", error.message);
      return;
    }
    if (!data?.length) return;

    const shots = data.map((row) => row.result?.shot_paths).filter(Boolean);
    if (shots.length) {
      await deletePageShots(shots, { supabase: db(), bucket: FREE_TOOL_SHOTS_BUCKET });
    }

    /**
     * ⚠️ THE AD CREATIVES GO HERE, AND THIS IS THE ONLY PLACE THEY GO. The run
     * route sweeps a CSV the moment it has been parsed but deliberately KEEPS an
     * ad, because the report has to show it. That makes this the sole delete path
     * for those files: skip it and every ad anyone ever submitted stays in the
     * bucket forever, quietly, with the row that pointed at it emptied out.
     */
    const uploads = data.map((row) => row.upload_path).filter(Boolean);
    if (uploads.length) {
      const { error: blobError } = await db().storage.from("free-tool-uploads").remove(uploads);
      if (blobError) console.warn("[freeToolStore] upload cleanup failed:", blobError.message);
    }

    const { error: updateError } = await db()
      .from("free_tool_runs")
      // upload_path is cleared with the result: they expire together, and a path
      // left behind would point at a blob this pass just deleted.
      .update({ result: null, upload_path: null })
      .in("id", data.map((row) => row.id));

    if (updateError) console.warn("[freeToolStore] prune failed:", updateError.message);
  })().catch((err) => console.warn("[freeToolStore] prune threw:", err.message));
}

/**
 * The run as a browser is allowed to see it.
 *
 * Strips the things a report page has no use for and a stranger has no business
 * holding: the token hash (a credential, even hashed), the IP bucket, the upload
 * path, and the email beyond confirming which address it went to.
 */
export function publicRun(run) {
  if (!run) return null;
  return {
    id: run.id,
    tool: run.tool,
    status: run.status,
    email: run.email,
    website_url: run.website_url,
    input: run.input || {},
    result: run.result || null,
    created_at: run.created_at,
  };
}
