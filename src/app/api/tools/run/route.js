/**
 * POST /api/tools/run — the verified link was opened, so now we spend.
 *
 * ⚠️ THIS IS THE ONLY PLACE IN THE FREE TOOLS THAT COSTS MONEY, and the only
 * thing standing in front of it is a token that arrived in somebody's inbox.
 * Verification before execution is the whole point: a fake address gets a bounced
 * email, not a Firecrawl crawl and a vision call.
 *
 * ⚠️ THE CLAIM IS A SINGLE UPDATE ... WHERE status = 'pending', NOT AN `if`.
 * Mail clients prefetch links and some prefetch them twice. A check in JS between
 * two round trips is exactly the window where both requests read "pending" and
 * both start a paid analysis. Postgres decides once; the loser renders the
 * winner's result.
 *
 * ⚠️ NDJSON, NOT A SPINNER. The visitor left for their inbox and came back to a
 * read that takes about a minute. A page with no visible progress for sixty
 * seconds looks broken, and they leave at exactly the moment the work is nearly
 * done. Same streaming shape as /api/onboarding/analyze.
 *
 * ⚠️ THE EMAIL IS SENT BEFORE THE STREAM CLOSES, ON PURPOSE. Once the response
 * ends the serverless instance can be frozen, so a fire-and-forget send is a coin
 * flip — and losing it means the visitor never gets the copy they gave us their
 * address for. Same lesson as project_done_means_durable.
 */

import { createAdminClient } from "@/services/database/admin";
import { looksLikeVerifyToken, isExpired } from "@/lib/tools/verifyToken";
import {
  claimRun,
  countPaidRuns,
  DAILY_RUN_CEILING,
  finishRun,
  failRun,
  getRunByToken,
  publicRun,
  releaseRun,
} from "@/lib/tools/freeToolStore";
import { runFreeTool } from "@/services/tools/runFreeTool";
import { runWithUsageMeter } from "@/lib/billing/usageContext";
import { PUBLIC_SPEND_SOURCES } from "@/lib/billing/publicSpend";
import { sendToolReportEmail } from "@/services/email/freeTools";

// A cold PageSpeed pass alone runs to 35s, on top of two Firecrawl scrapes, the
// identity read and a vision call over both viewports.
export const maxDuration = 300;

const encode = (obj) => new TextEncoder().encode(JSON.stringify(obj) + "\n");

const NDJSON_HEADERS = {
  "Content-Type": "application/x-ndjson; charset=utf-8",
  "Cache-Control": "no-store, no-transform",
  // Proxies that buffer defeat the entire point of streaming progress.
  "X-Accel-Buffering": "no",
};

/**
 * ⚠️ EVEN A REPLAY STREAMS, AND IT HAS TO. The client reads this endpoint as
 * NDJSON, which means one JSON object per LINE — a plain `Response.json()` body
 * carries no trailing newline, so the reader buffers it waiting for one that
 * never comes and the page sits on a spinner in front of a report it already has.
 * Errors still answer with an ordinary JSON status; only success is a stream.
 */
function streamOnce(event) {
  return new Response(
    new ReadableStream({
      start(controller) {
        controller.enqueue(encode(event));
        controller.close();
      },
    }),
    { headers: NDJSON_HEADERS },
  );
}

/** Best effort. An orphaned upload is untidy; a failed delete must never fail a finished report. */
async function sweepUpload(path) {
  if (!path) return;
  try {
    await createAdminClient().storage.from("free-tool-uploads").remove([path]);
  } catch (err) {
    console.warn("[tools/run] upload sweep failed:", err.message);
  }
}

/**
 * Does this run's upload still have a job to do once the analysis is written.
 *
 * ⚠️ AN AD IS KEPT, A CSV IS NOT, AND THE SPLIT IS ABOUT THE REPORT. The critique
 * is unreadable without the creative beside it — "the headline disappears against
 * the background" is a claim about something the reader has to be able to see,
 * the same reason the landing page findings carry their screenshots. A CSV has no
 * such job: nobody reads their own export back, and the numbers it held are in
 * the report already.
 *
 * Kept uploads are removed by the 30-day prune along with everything else bulky.
 */
const keepsUpload = (tool) => tool === "ad";

export async function POST(request) {
  const { token } = await request.json().catch(() => ({}));

  // Cheap rejection before touching the database, so a crawler walking /tools/r/
  // with junk paths costs a regex rather than a query.
  if (!looksLikeVerifyToken(token)) {
    return Response.json({ error: "That link isn't valid." }, { status: 400 });
  }

  const existing = await getRunByToken(token);
  if (!existing) return Response.json({ error: "That link isn't valid." }, { status: 404 });

  // ── Already run. Hand back what we have; never pay twice for one link. ──
  if (existing.status === "done" || existing.status === "failed") {
    return streamOnce({ type: "result", run: publicRun(existing), replayed: true });
  }
  if (existing.status !== "pending" && existing.status !== "verified") {
    return Response.json({ error: "That link isn't valid." }, { status: 400 });
  }
  if (isExpired(existing.expires_at)) {
    return Response.json(
      { error: "That link has expired. Start again and we'll send a fresh one.", expired: true },
      { status: 410 },
    );
  }

  /**
   * ── The global ceiling, BEFORE the claim. ──
   *
   * ⚠️ BEFORE, BECAUSE BEING AT CAPACITY IS OUR PROBLEM AND NOT THEIRS. This used
   * to run after the claim and answer with `failRun`, and `failed` counts against
   * the cap — so a visitor who happened to arrive on a busy day permanently spent
   * their one free go on that tool, got no report for it, and had their uploaded
   * ad swept for good measure. Checking first leaves the row pending, so their
   * link still works and their file is still there when they come back.
   *
   * ⚠️ AFTER THE REPLAY BRANCHES ABOVE, TOO. A finished run costs nothing to hand
   * back, and refusing to show somebody a report we have already written and
   * already paid for would be pure loss.
   *
   * Two requests can pass this and then both claim, so the ceiling can be
   * overshot by however many are in flight. That is correct for a runaway brake:
   * exactness here would cost a lock on every run to save a few dollars on a day
   * we are already refusing traffic.
   */
  if (await countPaidRuns() >= DAILY_RUN_CEILING) {
    return Response.json(
      { error: "The free tools are at capacity today. Your link still works, so try again tomorrow." },
      { status: 429 },
    );
  }

  // ── Claim it. The loser of a double-open gets null and replays. ──
  const run = await claimRun(token);
  if (!run) {
    const current = await getRunByToken(token);
    if (current?.status === "done" || current?.status === "failed") {
      return streamOnce({ type: "result", run: publicRun(current), replayed: true });
    }
    // Another request has it and has not finished. Telling the visitor to wait is
    // correct: a second analysis would be a second bill for one link.
    return Response.json(
      { error: "This one is already running. Give it a moment and refresh.", running: true },
      { status: 409 },
    );
  }

  const stream = new ReadableStream({
    async start(controller) {
      let closed = false;
      const send = (event) => {
        if (closed) return;
        try {
          controller.enqueue(encode(event));
        } catch {
          closed = true; // the visitor navigated away
        }
      };
      const close = () => {
        if (closed) return;
        closed = true;
        try { controller.close(); } catch { /* already gone */ }
      };

      try {
        send({ type: "start", tool: run.tool, website: run.website_url });

        // The only money-spending route in the free-tool flow. One scope over the
        // whole run so the analysis, the page reads and any search inside it all
        // record their cost — nobody to bill, but `free_tool` on /admin/cogs is
        // how the lead magnets get priced against the leads they produce.
        const result = await runWithUsageMeter(
          { publicSource: PUBLIC_SPEND_SOURCES.FREE_TOOL, action: run.tool },
          () => runFreeTool({
          tool: run.tool,
          // Becomes the folder the page screenshots are stored under, and the
          // thing the shot route checks a token against before serving one.
          runId: run.id,
          websiteUrl: run.website_url,
          input: run.input || {},
          uploadPath: run.upload_path,
          onProgress: (e) => send({ type: "progress", ...e }),
          // ⚠️ CANCELLING HAS TO STOP THE SPENDING, NOT JUST THE WAITING. Next
          // aborts this when the browser drops the connection, and it is passed
          // straight down to the expensive model calls.
          abortSignal: request.signal,
          }),
        );

        // A CSV goes as soon as it has been read. An ad creative stays, because
        // the report is about it and has to show it. See keepsUpload.
        if (!keepsUpload(run.tool)) await sweepUpload(run.upload_path);

        const saved = await finishRun(run.id, result);

        send({ type: "progress", step: "email", status: "Emailing your copy" });
        const mailed = await sendToolReportEmail({
          email: run.email,
          tool: run.tool,
          websiteUrl: run.website_url,
          result,
          token,
        });
        send({
          type: "progress",
          step: "email",
          // Honest either way. A visitor who is told the email is on its way and
          // never gets one assumes the whole thing failed.
          status: mailed.success ? `Sent to ${run.email}` : "Couldn't email your copy, but it's on screen",
          done: true,
        });

        send({ type: "result", run: publicRun(saved || { ...run, status: "done", result }) });
      } catch (err) {
        /**
         * ⚠️ CLOSING THE TAB IS NOT A FAILED RUN, AND IT USED TO BE TREATED AS
         * ONE. Navigating away aborts the request, which threw straight into this
         * block and marked the run 'failed' — a status that counts against the
         * cap. So wandering off mid-analysis burned the visitor's one free go on
         * that tool and left them nothing to show for it. We charge a free run
         * for a report; there is no report, so there is nothing to charge for.
         *
         * Handed back to 'pending' instead, which makes the link in their email
         * work again. The abort still stops the expensive calls the moment they
         * leave, so this costs us the partial spend and not the whole one.
         *
         * The upload is deliberately NOT swept here: they can click the link
         * again, and a run whose creative had been deleted underneath it would
         * fail for a reason they could do nothing about.
         */
        const abandoned = request.signal?.aborted || err?.name === "AbortError";
        if (abandoned) {
          console.warn("[tools/run] visitor left mid-run, releasing:", run.id);
          await releaseRun(run.id);
          // No `send` — the connection this would write to is already gone.
          return close();
        }

        console.error("[tools/run] failed:", err?.message);
        await failRun(run.id, err?.message || "run failed");
        await sweepUpload(run.upload_path);
        send({ type: "error", error: "Something went wrong finishing that. Sorry. Email team@blot.dev and we'll run it by hand." });
      } finally {
        close();
      }
    },
  });

  return new Response(stream, { headers: NDJSON_HEADERS });
}
