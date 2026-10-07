/**
 * Single entry point for every Fal image call.
 *
 *   runFalOp({ op, input }) → { ok: true, data } | { ok: false, error, suggestion }
 *
 * Responsibilities (so no individual model wrapper re-implements them):
 *   - resolve op → model slug via the deterministic registry (models.js)
 *   - enforce a wall-clock timeout (image gens are 5-30s; default 60s headroom)
 *   - retry transient failures (429 / 5xx / network) with backoff, never our own timeout
 *   - normalize ALL failures to { ok:false, error, suggestion } — callers never
 *     see raw Fal exceptions, and nothing silently returns null (the old
 *     removeBackground swallow-to-null pattern is gone for the new tool path)
 *
 *   ┌─ runFalOp ───────────────────────────────────────────────┐
 *   │  modelForOp(op) → slug                                    │
 *   │  attempt 0..maxRetries:                                   │
 *   │    race(fal.subscribe(slug,{input}), timeout)             │
 *   │      success → { ok:true, data }                          │
 *   │      retryable error → backoff, retry                     │
 *   │      fatal / retries exhausted → { ok:false, error, ... } │
 *   └──────────────────────────────────────────────────────────┘
 */

import { getFalClient } from "./client";
import { modelForOp } from "./models";
import { reserveGeneration, refundGeneration, getCredits } from "@/lib/billing/credits";
import { TOPUP_PER_CREDIT_USD } from "@/lib/billing/creditConfig";
import { logEvent } from "@/lib/utils/eventLog";

const DEFAULT_TIMEOUT_MS = 60_000;
const DEFAULT_MAX_RETRIES = 2; // 3 attempts total

// Retryable: rate limits, transient upstream/server, network resets.
const RETRYABLE_STATUS = new Set([429, 500, 502, 503, 504, 529]);
const RETRYABLE_MESSAGE = /rate.?limit|timeout|timed out|ECONNRESET|ETIMEDOUT|EAI_AGAIN|fetch failed|socket hang up|\b5\d\d\b/i;

function statusOf(err) {
  return err?.status ?? err?.response?.status ?? err?.statusCode ?? null;
}

/**
 * Extract the diagnostic payload a Fal error carries beyond its bare message.
 * A 422 from @fal-ai/client is a ValidationError whose `.message` is often just
 * "Unprocessable Entity" — the real reason (which field failed, or a content
 * refusal) lives in `body.detail` / `fieldErrors`, and `requestId` is the
 * dashboard lookup key. Logging only `err.message` discards all of it, which is
 * why a 422 used to be unexplainable. Returns a compact object for the warn log.
 */
function falErrorDetail(err) {
  if (!err || typeof err !== "object") return {};
  const detail = {};
  const status = statusOf(err);
  if (status != null) detail.status = status;
  if (err.requestId) detail.requestId = err.requestId;
  // ValidationError exposes a `fieldErrors` getter; fall back to raw body.detail.
  const fieldErrors = err.fieldErrors ?? err.body?.detail;
  if (fieldErrors) detail.fieldErrors = fieldErrors;
  else if (err.body) detail.body = err.body;
  return detail;
}

/**
 * Serialize the fal error detail at FULL depth for the warn log. `console.warn`'s
 * default inspect depth (2) collapses the two fields that actually explain a 422 —
 * `fieldErrors[].loc` (which field the model rejected) and `fieldErrors[].input`
 * (what we sent) — into `[Array]` / `[Object]`, so a content refusal reads as
 * unexplainable. fal's fieldErrors/body are plain JSON, but wrap in try/catch in
 * case an unexpected error object carries a circular ref.
 */
function falErrorDetailString(err) {
  try {
    return JSON.stringify(falErrorDetail(err), null, 2);
  } catch {
    return String(err?.message || "unserializable fal error");
  }
}

function isRetryable(err) {
  // OUR timer gave up, but Fal is still running that job and bills it when it finishes.
  // Resubmitting paid for the same picture up to three times while the user was refunded.
  if (err?.ownTimeout) return false;
  const status = statusOf(err);
  if (status && RETRYABLE_STATUS.has(status)) return true;
  if (status && status >= 400 && status < 500) return false; // 4xx (not 429) is fatal
  return RETRYABLE_MESSAGE.test(err?.message || "");
}

function normalizeError(err) {
  const status = statusOf(err);
  if (status === 429 || /rate.?limit/i.test(err?.message || "")) {
    return {
      error: "The image service is busy right now.",
      suggestion: "Give it a few seconds and try again.",
    };
  }
  if (/timeout|timed out/i.test(err?.message || "")) {
    return {
      error: "That image took too long to generate.",
      suggestion: "Try again, or simplify what you're asking for.",
    };
  }
  // A transient upstream/server error that exhausted retries — another try may work.
  if (status && RETRYABLE_STATUS.has(status)) {
    return {
      error: "The image service had a hiccup.",
      suggestion: "Give it a moment and try again.",
    };
  }
  // Fatal (e.g. a 422 the model returned for this specific input) — retrying the
  // exact same thing won't help. Keep the user message simple and point them at
  // support; the full technical reason is captured in event_logs for us to review.
  return {
    error: "Couldn't generate that image.",
    suggestion: "Try a different image or wording. If it keeps happening, reach out to support.",
  };
}

/**
 * Compact, human-readable version of a Fal failure for surfacing during the reel
 * test phase. Pulls the bits normalizeError throws away: HTTP status, the real
 * validation/refusal reason (body.detail / fieldErrors), and the requestId for
 * dashboard lookup. Without this a 422 content-refusal reads as a generic
 * "couldn't generate" and we can't tell why one model failed where another worked.
 */
function rawErrorDetail(err) {
  if (!err || typeof err !== "object") return err?.message || "unknown error";
  const parts = [];
  const status = statusOf(err);
  if (status != null) parts.push(`status ${status}`);
  const fieldErrors = err.fieldErrors ?? err.body?.detail;
  if (fieldErrors) parts.push(typeof fieldErrors === "string" ? fieldErrors : JSON.stringify(fieldErrors));
  else if (err.message) parts.push(err.message);
  if (err.requestId) parts.push(`req ${err.requestId}`);
  return parts.join(" — ");
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function withTimeout(promise, ms) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(Object.assign(new Error(`Fal timeout after ${ms}ms`), { ownTimeout: true })), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

/**
 * @param {Object} args
 * @param {"edit"|"remove_bg"|"upscale"|"inpaint"|"segment"} args.op — used for logging + registry lookup
 * @param {string} [args.slug] — explicit model slug override. When given, skips the
 *   op→model registry.
 * @param {Object} args.input — model input (image_url(s), prompt, etc.)
 * @param {number} [args.timeoutMs]
 * @param {number} [args.maxRetries]
 * @param {Object} [args.meter] — credit metering: { userId, supabase, action, metadata }.
 *   When present, credits are reserved (atomically) BEFORE the Fal call and
 *   refunded if it fails. Insufficient balance returns { ok:false, outOfCredits:true }.
 * @returns {Promise<{ok: true, data: any} | {ok: false, error: string, suggestion: string}>}
 */
/**
 * Cost-relevant facts about a generation, read off the payload actually sent.
 *
 * Each video model formats duration differently — Seedance an integer, Kling a
 * numeric string, Veo an enum like "8s" — so normalize to seconds. Anything we
 * cannot parse returns undefined, which prices at the slug's baseline (today's
 * behavior) rather than guessing.
 */
function generationParams(op, input) {
  const raw = input?.duration;
  const durationSec =
    typeof raw === "number" ? raw : typeof raw === "string" ? parseFloat(raw) : NaN;
  return {
    op,
    ...(Number.isFinite(durationSec) && durationSec > 0 && { durationSec }),
    ...(input?.resolution && { resolution: input.resolution }),
  };
}

/**
 * Reserve credits for a generation we are ABOUT to pay for.
 *
 * Kept apart from runFalOp so every path that pays Fal charges by the same rules: two
 * implementations of "what does this cost" is how a price drifts from what Fal bills us.
 *
 * @returns {Promise<{ok: true, reservedSplit: object, reserved: boolean}
 *                  |{ok: false, error: string, suggestion: string, outOfCredits?: boolean}>}
 *   ok:false is a REFUSAL — the caller must not spend Fal money.
 */
export async function reserveForOp({ op, slug, input, meter }) {
  const none = { fromSub: null, fromRollover: null, reservationId: null };
  if (!meter?.userId || !meter?.supabase) {
    // No meter means NO reservation and NO debit — the generation still runs and
    // we pay Fal for it. On a reel that is ~$1.50-$2.00 given away per call, and
    // nothing about the response says anything went wrong. Loud on purpose.
    console.warn(
      `[fal/${op}] UNMETERED generation (${slug}) — no meter, so no credits reserved `
        + `and none debited. This cost is absorbed by us. Pass meterFor(ctx, "image"|"video").`,
    );
    return { ok: true, reserved: false, reservedSplit: none };
  }
  {
    const res = await reserveGeneration({
      userId: meter.userId, slug, action: meter.action || op,
      supabase: meter.supabase, metadata: meter.metadata || {},
      // Price from the payload we are ABOUT TO SEND, not from the slug alone.
      // Reading the real input is what keeps the charge honest: it cannot drift
      // from what Fal bills us the way a hardcoded per-clip price does.
      params: generationParams(op, input),
    });
    if (!res.ok) {
      // `failed` means the credit system itself errored — that is NOT out of
      // credits, so don't tell the user to top up. Only a clean ok:false
      // (genuine insufficient balance) shows the out-of-credits message.
      if (res.failed) {
        return {
          ok: false,
          error: "Couldn't start that generation just now.",
          suggestion: "Try again in a moment.",
        };
      }
      // Distinguish a true empty balance from purchased credits held back by the
      // auto-spend toggle — the fix differs (buy vs flip a setting).
      let heldBack = false;
      let plan = "free";
      let purchasedDollars = 0;
      try {
        const c = await getCredits(meter.userId, meter.supabase);
        heldBack = (c.spendable ?? 0) <= 0 && (c.purchasedLeft ?? 0) > 0;
        plan = c.plan || "free";
        purchasedDollars = (c.purchasedLeft ?? 0) * TOPUP_PER_CREDIT_USD;
      } catch {
        // Couldn't check — fall back to the generic out-of-credits message.
      }
      // Raise the SAME signal the pre-turn gate raises, so the billing modal opens
      // instead of the user reading about it in chat. Payload matches the 402 the
      // chat route returns, so the client handler and the modal need no special
      // case. No-ops without a live stream (background builds).
      meter.emitSSE?.({
        type: "out_of_credits",
        plan,
        heldBack,
        purchasedDollars,
      });
      return {
        ok: false,
        outOfCredits: true,
        // The exact credit state AT THE MOMENT OF REFUSAL. Callers without a live
        // stream (the ad-sets build) hand this straight to the billing modal
        // rather than re-checking: a re-check can report "fine" when a few
        // credits remain that just aren't enough for THIS generation.
        creditState: { plan, heldBack, purchasedDollars },
        heldBack,
        error: heldBack ? "Your plan credits ran out." : "You're out of credits for that.",
        suggestion: heldBack
          ? "You have purchased credits, but auto-spend is off. Turn it on in Billing to use them."
          : "Add credits or upgrade to keep generating.",
        credits: res.credits,
        balance: res.balance,
      };
    }
    return {
      ok: true,
      reserved: true,
      reservedSplit: {
        fromSub: res.fromSub,
        fromRollover: res.fromRollover,
        // Identifies the debit row, so a refund can also reverse its recorded cost.
        reservationId: res.reservationId,
      },
    };
  }
}

/**
 * Give back credits for a generation that never produced anything.
 *
 * Extracted alongside reserveForOp: a queued clip is refunded from a cron sweep rather
 * than from the request that started it, and it has to come back from the SAME pools and
 * by the same per-second arithmetic it was charged by.
 */
export async function refundForOp({ op, slug, input, meter, reservedSplit }) {
  if (!reservedSplit?.reservationId && !reservedSplit?.fromSub && !reservedSplit?.fromRollover) return;
  try {
    await refundGeneration({
      userId: meter.userId, slug, metadata: meter.metadata || {},
      fromSub: reservedSplit.fromSub, fromRollover: reservedSplit.fromRollover,
      reservationId: reservedSplit.reservationId,
      // Refund from the SAME facts we charged from, so a per-second video comes back
      // whole rather than at its baseline length.
      params: generationParams(op, input),
    });
  } catch (refundErr) {
    console.error("[fal/run] credit refund after failure failed:", refundErr?.message);
  }
}

export async function runFalOp({ op, slug: slugOverride, input, timeoutMs = DEFAULT_TIMEOUT_MS, maxRetries = DEFAULT_MAX_RETRIES, meter }) {
  const { slug, defaultParams } = slugOverride
    ? { slug: slugOverride, defaultParams: {} }
    : modelForOp(op);
  const fal = getFalClient();
  const mergedInput = { ...defaultParams, ...input };

  const reservation = await reserveForOp({ op, slug, input: mergedInput, meter });
  if (!reservation.ok) return reservation;
  const { reserved, reservedSplit } = reservation;

  let lastErr;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const result = await withTimeout(
        fal.subscribe(slug, { input: mergedInput }),
        timeoutMs,
      );
      return { ok: true, data: result?.data };
    } catch (err) {
      lastErr = err;
      const retryable = isRetryable(err);
      console.warn(
        `[fal/run] ${op} (${slug}) attempt ${attempt + 1}/${maxRetries + 1} failed: ${err?.message}${retryable && attempt < maxRetries ? " — retrying" : ""}\n${falErrorDetailString(err)}`,
      );
      if (!retryable || attempt === maxRetries) break;
      await sleep(500 * 2 ** attempt); // 500ms, 1s, 2s...
    }
  }
  // Generation failed after retries — refund the reserved credits to the pool(s)
  // they came from.
  if (reserved) await refundForOp({ op, slug, input: mergedInput, meter, reservedSplit });
  // Persist the failure to event_logs so we can see WHICH user hit WHAT error
  // and why — the user only ever sees the simple normalizeError message, while
  // the full fal reason (status, fieldErrors, requestId, the prompt we sent)
  // lands here for us to review. Awaited (not fire-and-forget after return) so
  // the write completes before a serverless function can freeze; logEvent never
  // throws, so it can't break the failure path.
  await logEvent({
    level: "error",
    source: "fal",
    eventType: `fal.${op}_failed`,
    message: rawErrorDetail(lastErr),
    context: {
      op,
      slug,
      status: statusOf(lastErr),
      request_id: lastErr?.requestId || null,
      // The full upstream reason: which field the model rejected (loc) and what
      // it saw (input). This is the diagnostic gold the console log truncated.
      field_errors: lastErr?.fieldErrors ?? lastErr?.body?.detail ?? null,
      // What we sent — prompt text + image count, not the raw signed URLs.
      prompt: typeof mergedInput?.prompt === "string" ? mergedInput.prompt.slice(0, 1000) : null,
      image_count: Array.isArray(mergedInput?.image_urls)
        ? mergedInput.image_urls.length
        : (mergedInput?.image_url ? 1 : 0),
      aspect_ratio: mergedInput?.aspect_ratio || null,
      attempts: maxRetries + 1,
    },
    userId: meter?.userId || null,
  });

  // `detail` carries the real reason (status + validation/refusal text) for
  // callers that want to surface it (reels, during the test phase). The
  // normalized error/suggestion stay user-friendly for the image tools.
  return { ok: false, ...normalizeError(lastErr), detail: rawErrorDetail(lastErr) };
}

/**
 * Pull the first output image URL from a Fal result, covering both shapes:
 *   { image: { url } }          (birefnet, some single-image models)
 *   { images: [{ url }, ...] }  (nano-banana, most generators)
 * Returns null if neither is present.
 */
export function extractImageUrl(data) {
  if (!data) return null;
  if (data.image?.url) return data.image.url;
  if (Array.isArray(data.images) && data.images[0]?.url) return data.images[0].url;
  return null;
}

/**
 * Pull the first output image's pixel dimensions from a Fal result. Fal image
 * objects carry { url, width, height, ... } on both shapes (single `image` or
 * `images[]`). Returns { width, height } with nulls when absent — dimension
 * capture is best-effort and never blocks a generation.
 */
export function extractImageMeta(data) {
  const img = data?.image?.url
    ? data.image
    : Array.isArray(data?.images)
      ? data.images[0]
      : null;
  const w = Number(img?.width);
  const h = Number(img?.height);
  return {
    width: Number.isFinite(w) && w > 0 ? Math.round(w) : null,
    height: Number.isFinite(h) && h > 0 ? Math.round(h) : null,
  };
}
