import { createHash } from "crypto";
import { logEvent } from "@/lib/utils/eventLog";

/**
 * Blot's OWN marketing conversions, reported to Meta from the server.
 *
 * ⚠️ THIS EXISTS BECAUSE A URL RULE COUNTED ONE SIGNUP AS FIVE. Events Manager
 * derived `Lead` from `URL contains signup=1`, and Meta's rule engine re-reads
 * the address bar on every history change — which WorkspaceContext performs on
 * every panel open. On 2026-09-05 that reported 5 leads against 2 landing page
 * views and 1 real account, and priced the campaign at $4.94 per signup when the
 * truth was $24.71. See [[project_login_only_and_signup_pixel]].
 *
 * ⚠️ THE FIX IS NOT "A BETTER URL READER". A signup is a fact only the server
 * holds, and reporting it from the browser means smuggling it out through a
 * query parameter that can be bookmarked, shared or re-visited — every one of
 * which fires a conversion for an account that was not created. The parameter
 * was the bug, so the parameter is gone.
 *
 * ⚠️ AND IT IS THE ONLY ROAD THAT CONTINUES. The event Blot actually cares about
 * is a trial converting to paid, which happens in a Stripe webhook days later
 * with no browser anywhere in the request. A pixel cannot report that at all.
 * Send a second event through here when that day comes; do not reach for fbq().
 */

const API_VERSION = "v21.0";

/**
 * ⚠️ THE SAME PIXEL THE BROWSER USES, DELIBERATELY. Server events and pixel
 * events land in one dataset, so the live ad set optimising for
 * `custom_event_type: LEAD` keeps working without being re-pointed. A second
 * pixel here would split the campaign's signal in half.
 * Mirrors components/features/analytics/MetaPixel — change both together.
 */
const PIXEL_ID = "1111146234549821";

/** Meta wants lowercase, trimmed, then SHA-256. Anything else silently mismatches. */
function hashEmail(email) {
  if (!email || typeof email !== "string") return null;
  const normalized = email.trim().toLowerCase();
  if (!normalized) return null;
  return createHash("sha256").update(normalized).digest("hex");
}

/**
 * Rebuild Meta's click cookie from an fbclid we captured ourselves.
 *
 * ⚠️ FALLBACK ONLY — the real `_fbc` always wins. It is used when the cookie is
 * absent but our own attribution cookie still holds the click id, which is the
 * shape of a signup that crossed a browser boundary. The `fb.1.` prefix is
 * Meta's documented format (`fb.<subdomainIndex>.<createdAt>.<fbclid>`) and the
 * subdomain index is a guess worth confirming against a real `_fbc` from a live
 * click before trusting the attribution it produces.
 */
function reconstructFbc(fbclid, at) {
  if (!fbclid) return null;
  const ts = Number.isFinite(at) ? at : Date.now();
  return `fb.1.${ts}.${fbclid}`;
}

/**
 * Report one conversion.
 *
 * ⚠️ NEVER THROWS. It is called from a redirect path where a marketing event is
 * worth strictly less than the signup it describes. Every failure is logged and
 * swallowed, the same rule the attribution stamp beside it already follows.
 *
 * @param {object}  p
 * @param {string}  p.eventName        Meta event name, e.g. "Lead".
 * @param {string}  p.eventId          Dedup key. ⚠️ MUST be stable for this
 *   conversion — the user id, never a random value — so a retry, or a browser
 *   event added later, collapses into one instead of counting twice.
 * @param {string}  [p.email]          Hashed here, never sent raw.
 * @param {string}  [p.eventSourceUrl] Where the person ended up.
 * @param {object}  [p.cookies]        { fbp, fbc } straight off the request.
 * @param {object}  [p.attribution]    Our own record, for the fbc fallback.
 * @param {string}  [p.clientIp]
 * @param {string}  [p.userAgent]
 * @param {string}  [p.userId]         For the log row only.
 * @param {string}  [p.testEventCode]  ⚠️ VERIFICATION ONLY, NEVER SET IN
 *   PRODUCTION. An event carrying this lands in Events Manager's Test Events tab
 *   and is excluded from the dataset, which is the only way to prove the payload
 *   shape without putting a conversion for a non-existent account into the
 *   numbers this whole module exists to keep honest. It is a parameter rather
 *   than an env var so it cannot be left switched on by a stray deploy.
 */
export async function sendConversion({
  eventName,
  eventId,
  email = null,
  eventSourceUrl = null,
  cookies = {},
  attribution = null,
  clientIp = null,
  userAgent = null,
  userId = null,
  testEventCode = null,
}) {
  const token = process.env.META_CAPI_ACCESS_TOKEN;
  if (!token) {
    // ⚠️ A MISSING TOKEN IS A DEPLOY MISTAKE, NOT A QUIET NO-OP. Without this
    // line the conversion silently stops being reported and the first symptom is
    // a campaign that looks like it stopped working.
    await logEvent({
      level: "warn",
      source: "meta-capi",
      eventType: "capi.token_missing",
      message: "META_CAPI_ACCESS_TOKEN is not set, so no conversion was reported",
      context: { event_name: eventName },
      userId,
    });
    return { ok: false, reason: "no_token" };
  }

  const fbc = cookies.fbc
    || reconstructFbc(attribution?.last?.fbclid || attribution?.first?.fbclid, attribution?.last?.at);

  const userData = {
    ...(hashEmail(email) ? { em: [hashEmail(email)] } : {}),
    ...(cookies.fbp ? { fbp: cookies.fbp } : {}),
    ...(fbc ? { fbc } : {}),
    ...(clientIp ? { client_ip_address: clientIp } : {}),
    ...(userAgent ? { client_user_agent: userAgent } : {}),
  };

  const payload = {
    ...(testEventCode ? { test_event_code: testEventCode } : {}),
    data: [{
      event_name: eventName,
      event_time: Math.floor(Date.now() / 1000),
      event_id: eventId,
      action_source: "website",
      ...(eventSourceUrl ? { event_source_url: eventSourceUrl } : {}),
      user_data: userData,
    }],
  };

  try {
    const res = await fetch(
      `https://graph.facebook.com/${API_VERSION}/${PIXEL_ID}/events?access_token=${encodeURIComponent(token)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      }
    );
    const body = await res.json().catch(() => null);

    if (!res.ok || body?.error) {
      // ⚠️ THE FAILURE MODE THIS GUARDS IS SILENCE. An expired token makes every
      // POST fail with nothing on screen, which is worse than the over-count it
      // replaced: at least a wrong number is visible. `matched` below is Meta's
      // count of events it accepted, so a 200 with 0 is also a failure.
      await logEvent({
        level: "error",
        source: "meta-capi",
        eventType: "capi.send_failed",
        message: `Meta rejected the ${eventName} conversion`,
        context: { status: res.status, error: body?.error?.message || null, event_name: eventName },
        userId,
      });
      return { ok: false, reason: "rejected" };
    }

    if (body?.events_received !== 1) {
      await logEvent({
        level: "warn",
        source: "meta-capi",
        eventType: "capi.not_received",
        message: `Meta accepted the request but recorded ${body?.events_received ?? "no"} events`,
        context: { events_received: body?.events_received ?? null, event_name: eventName },
        userId,
      });
      return { ok: true };
    }

    /**
     * ⚠️ SUCCESS IS LOGGED TOO, AND THAT IS NOT DEBUG NOISE. Logging only
     * failures makes silence ambiguous: no row means either "it worked" or "the
     * code never ran", and those need opposite responses. This is the row that
     * answers "did we tell Meta about this signup", which is the same question
     * lib/utils/attribution.js exists to answer from the other side — that file
     * was written after a campaign reported 14 leads against zero accounts and
     * we had no way to check Meta's homework.
     *
     * ⚠️ `identifiers` IS KEY NAMES, NEVER VALUES. `em` is a hashed address and
     * `fbp`/`fbc` identify a browser, so the list says WHICH signals went with a
     * conversion without putting any of them in a log table. Read it when
     * attribution degrades: a run of signups that went out with only `em` is a
     * different problem from one that went out with everything.
     */
    await logEvent({
      level: "info",
      source: "meta-capi",
      eventType: "capi.sent",
      message: `Reported ${eventName} to Meta`,
      context: {
        event_name: eventName,
        event_id: eventId,
        identifiers: Object.keys(userData),
        reconstructed_fbc: Boolean(fbc && !cookies.fbc),
      },
      userId,
    });
    return { ok: true };
  } catch (err) {
    await logEvent({
      level: "error",
      source: "meta-capi",
      eventType: "capi.request_failed",
      message: `Could not reach Meta to report ${eventName}`,
      context: { error: err?.message || String(err), event_name: eventName },
      userId,
    });
    return { ok: false, reason: "unreachable" };
  }
}

export const __test__ = { hashEmail, reconstructFbc, PIXEL_ID };
