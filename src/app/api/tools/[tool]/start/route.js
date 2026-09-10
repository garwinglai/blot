/**
 * POST /api/tools/[tool]/start — take the submission, send the link, spend nothing.
 *
 * ⚠️ THIS ROUTE COSTS US ALMOST NOTHING AND THAT IS THE ENTIRE DESIGN. Verifying
 * the address happens BEFORE the analysis, so everything expensive — Firecrawl,
 * PageSpeed, the vision call — waits behind a click in an inbox somebody actually
 * owns. A fake address gets a row and an email that bounces, not a crawl.
 *
 * ⚠️ THE CAP IS CHECKED HERE, NOT AT RUN TIME. Telling somebody they have already
 * used a tool after they have filled in a form, gone to their inbox and clicked a
 * link is the rudest possible moment to say it. They find out before they have
 * spent anything, and the answer names the tools they can still use.
 *
 * ⚠️ THE RAW TOKEN NEVER REACHES THIS RESPONSE. It goes in the email and nowhere
 * else — handing it back to the browser would let the submitter start the
 * analysis without ever proving the inbox is theirs, which is the one thing this
 * whole route exists to establish.
 */

import { NextResponse } from "next/server";
import { isBlockedBot } from "@/lib/security/botGate";
import { createAdminClient } from "@/services/database/admin";
import { clientIp, hashIp } from "@/lib/onboarding/leadToken";
import { sendToolVerifyEmail } from "@/services/email/freeTools";
import {
  TOOL_BY_SLUG,
  OBJECTIVE_KEYS,
  validEmail,
  validateWebsite,
  isReachable,
} from "@/lib/tools/intake";
import { coerceField, typedFieldsForObjective } from "@/lib/tools/campaignFields";
import {
  countPaidRuns,
  countRecentRuns,
  createRun,
  DAILY_RUN_CEILING,
  hasUsedTool,
  toolsUsed,
} from "@/lib/tools/freeToolStore";

// One reachability check plus an insert and a send. Nothing here crawls.
export const maxDuration = 30;

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

/**
 * Deliberately tighter than the pre-signup lead route's 3/hour and 10/day.
 *
 * That flow gives a visitor one analysis per lead and expects retries as they fix
 * a typo. This one hands out three, and a single origin legitimately needs at
 * most three submissions plus a couple of corrections.
 */
const PER_IP_HOURLY = 4;
const PER_IP_DAILY = 8;

/** Uploads: 25MB matches the bucket. Anything bigger is refused before it is read. */
const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;
const IMAGE_MIME = ["image/jpeg", "image/png", "image/webp", "image/gif"];
const VIDEO_MIME = ["video/mp4", "video/quicktime", "video/webm"];
const CSV_MIME = ["text/csv", "application/csv", "text/plain", "application/vnd.ms-excel"];

const bad = (error, status = 400, extra = {}) => NextResponse.json({ error, ...extra }, { status });

/**
 * Read the submission out of either a JSON body or a multipart form.
 *
 * The ad and campaign tools both post a file; the landing page tool does not, and
 * making it use multipart just to keep this function simple would cost it
 * ordinary JSON error handling for no benefit.
 */
async function readSubmission(request) {
  const type = request.headers.get("content-type") || "";
  if (!type.includes("multipart/form-data")) {
    const body = await request.json().catch(() => ({}));
    return { fields: body || {}, file: null };
  }

  const form = await request.formData();
  const fields = {};
  let file = null;
  for (const [key, value] of form.entries()) {
    if (key === "file" && typeof value === "object" && value?.arrayBuffer) file = value;
    else if (typeof value === "string") fields[key] = value;
  }
  // `payload` carries the nested tool-specific object (the campaign's metrics) that
  // multipart cannot express. Parsed here so both transports hand the validators
  // the same shape.
  if (typeof fields.payload === "string") {
    try {
      Object.assign(fields, JSON.parse(fields.payload));
    } catch {
      /* a malformed payload just leaves the flat fields; validation catches it */
    }
    delete fields.payload;
  }
  return { fields, file };
}

/**
 * Per-tool input validation. Returns `{ input }` or `{ error }`.
 *
 * `siteUrl` is the already-normalized, already-SSRF-checked website from the one
 * URL field, passed in rather than re-derived so there is exactly one definition
 * of what address this submission is about.
 */
function validateToolInput(toolKey, fields, file, siteUrl) {
  const objective = typeof fields.objective === "string" ? fields.objective.trim() : "";
  const objectiveOk = OBJECTIVE_KEYS.includes(objective);

  if (toolKey === "landing_page") {
    /**
     * ⚠️ THE PAGE IS THE URL THEY TYPED. There is no separate "page to read"
     * field any more — one box asked twice for what was nearly always the same
     * address. Whatever they paste is what Blot opens, so a product page is read
     * by pasting the product page.
     *
     * The stored key stays `page_url` rather than collapsing into `website_url`:
     * runFreeTool reads the homepage separately for business context, so the row
     * genuinely holds two different addresses and they should not share a name.
     */
    return { input: { page_url: siteUrl, objective: objectiveOk ? objective : null } };
  }

  if (toolKey === "ad") {
    if (!objectiveOk) return { error: "Pick what this ad is meant to do." };
    if (!file) return { error: "Add the ad image or video you want reviewed." };
    if (file.size > MAX_UPLOAD_BYTES) return { error: "That file is over 25MB. A smaller export will go through." };

    const mime = String(file.type || "").toLowerCase();
    const isImage = IMAGE_MIME.includes(mime);
    const isVideo = VIDEO_MIME.includes(mime);
    if (!isImage && !isVideo) return { error: "That file isn't an image or video I can open. JPG, PNG, WEBP, MP4 or MOV." };

    const goal = typeof fields.goal === "string" ? fields.goal.trim().slice(0, 300) : "";
    return {
      input: { objective, media_kind: isVideo ? "video" : "image", mime_type: mime, goal: goal || null },
      needsUpload: true,
    };
  }

  if (toolKey === "campaign") {
    if (!objectiveOk) return { error: "Pick what this campaign is optimizing for." };

    /**
     * ⚠️ THE EXPORT IS REQUIRED, AND THE SERVER SAYS SO RATHER THAN TRUSTING THE
     * FORM TO. There is no type-it-in path any more: Blot cannot say anything
     * worth reading about a campaign it has no numbers for. Leaving the old
     * JSON-only branch in would keep alive a route the UI never exercises and
     * nothing tests.
     */
    if (!file) return { error: "Add your Ads Manager export." };

    const mime = String(file.type || "").toLowerCase();
    if (!CSV_MIME.includes(mime) && !/\.csv$/i.test(file.name || "")) {
      return { error: "That doesn't look like a CSV. Export it from Ads Manager as a .csv." };
    }
    if (file.size > 2 * 1024 * 1024) {
      return { error: "That CSV is over 2MB. Export a single campaign rather than the whole account." };
    }

    /**
     * ⚠️ THE TYPED NUMBERS ARE CHECKED HERE, NOT AT RUN TIME, AND THE DIFFERENCE
     * IS THE WHOLE FREE RUN. Verification comes before execution, so a submission
     * that validated only inside diagnoseCampaign would send the email, be
     * confirmed, consume the one free go on this tool, and only then tell the
     * owner they had left the daily budget blank.
     *
     * Only the TYPED fields, because the delivery and result columns come out of
     * the file, which is not parsed until the run.
     */
    const metrics = fields.metrics && typeof fields.metrics === "object" ? fields.metrics : {};
    for (const field of typedFieldsForObjective(objective)) {
      const { error } = coerceField(field, metrics[field.key]);
      if (error) return { error };
    }

    return {
      input: { objective, metrics, source: "csv" },
      needsUpload: true,
    };
  }

  return { error: "Unknown tool." };
}

export async function POST(request, { params }) {
  // Unauthenticated, and it mails a link to whatever address it is handed.
  // Unprotected that is our domain sending mail to strangers on request, which
  // costs us deliverability rather than dollars — the more expensive currency.
  if (await isBlockedBot(request, "tools/start")) {
    return NextResponse.json({ error: "Access denied" }, { status: 403 });
  }

  const { tool: slug } = await params;
  const meta = TOOL_BY_SLUG[slug];
  if (!meta) return bad("Unknown tool.", 404);

  const { fields, file } = await readSubmission(request);

  const email = typeof fields.email === "string" ? fields.email.trim() : "";
  if (!validEmail(email)) return bad("That email address doesn't look right.");

  const site = validateWebsite(fields.website);
  if (site.error) return bad(site.error);

  const toolInput = validateToolInput(meta.key, fields, file, site.url);
  if (toolInput.error) return bad(toolInput.error);

  // ── The cap, before anything else costs anybody anything. ──
  if (await hasUsedTool(email, meta.key)) {
    const used = await toolsUsed(email);
    return bad(
      `You've already used the ${meta.name.toLowerCase()} on this address. Each tool is one free run per email.`,
      409,
      { alreadyUsed: true, toolsUsed: used },
    );
  }

  // ── Abuse controls. Postgres first: it is the only count shared across instances. ──
  // ⚠️ ALL THREE COUNTS IN ONE ROUND TRIP. They are independent questions and
  // every one of them has to be answered before we mail anything, so asking them
  // in sequence would put three round trips in front of a form submit for no
  // reason. Postgres is the only place any of these counts is shared across
  // instances, which is why none of them lives in memory.
  const ipHash = hashIp(clientIp(request));
  const [lastHour, lastDay, paidToday] = await Promise.all([
    countRecentRuns(ipHash, HOUR_MS),
    countRecentRuns(ipHash, DAY_MS),
    countPaidRuns(DAY_MS),
  ]);
  if (lastHour >= PER_IP_HOURLY || lastDay >= PER_IP_DAILY) {
    return bad("That's a few requests in a short window. Try again a little later.", 429);
  }
  // The global backstop. Refuses rather than defers: unlike the onboarding flow
  // there is no signed-in state to fall back into, so a visitor who is told to
  // come back tomorrow is better served than one left waiting.
  if (paidToday >= DAILY_RUN_CEILING) {
    return bad("The free tools are at capacity for today. Try again tomorrow.", 429);
  }

  // ── Is the website real? A typo caught here saves an email into a dead end. ──
  if (!(await isReachable(site.url))) {
    return bad("I couldn't reach that website. Check the address and try again.");
  }

  // ── Park the file, if there is one. ──
  //
  // ⚠️ THE UPLOAD HAPPENS BEFORE THE ROW SO A FAILED UPLOAD COSTS NOTHING. Written
  // under a random key rather than the row id, because the row does not exist yet
  // and inventing an id here to name a path is how a path and a primary key drift
  // apart. The path is stored on the row and deleted the moment the run finishes.
  let uploadPath = null;
  if (toolInput.needsUpload && file) {
    const admin = createAdminClient();
    const ext = (file.name || "").match(/\.[a-z0-9]{1,5}$/i)?.[0] || "";
    uploadPath = `${crypto.randomUUID()}${ext.toLowerCase()}`;
    const { error } = await admin.storage
      .from("free-tool-uploads")
      .upload(uploadPath, Buffer.from(await file.arrayBuffer()), {
        contentType: file.type || "application/octet-stream",
        upsert: false,
      });
    if (error) {
      console.error("[tools/start] upload failed:", error.message);
      return bad("I couldn't read that file. Try uploading it again.", 502);
    }
  }

  const created = await createRun({
    email,
    tool: meta.key,
    websiteUrl: site.url,
    input: toolInput.input,
    uploadPath,
    ipHash,
  });
  if (!created) return bad("Something went wrong starting that. Try again in a moment.", 500);

  const sent = await sendToolVerifyEmail({
    email,
    tool: meta.key,
    websiteUrl: site.url,
    token: created.token,
  });

  // ⚠️ A SEND FAILURE IS REPORTED, NOT SWALLOWED. The row exists and the token is
  // now unreachable — it was never anywhere but that email — so a visitor told
  // "check your inbox" would wait forever for a message that was never sent.
  if (!sent.success) {
    console.error("[tools/start] verify email failed:", sent.error);
    return bad("I couldn't send the confirmation email. Check the address and try again.", 502);
  }

  return NextResponse.json({ ok: true, email, tool: meta.key });
}
