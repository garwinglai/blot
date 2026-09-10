/**
 * One door in front of every endpoint a stranger can reach that spends money.
 *
 * This wraps Vercel BotID rather than each route calling it directly, for one
 * reason: the check has two outcomes that are not the same thing, and it reports
 * them identically.
 *
 *   - "this is a bot"    — a verdict, worth acting on.
 *   - "I could not tell" — an absence, arriving as the same `isBot: true`.
 *
 * ⚠️ THE SECOND ONE TOOK THE WHOLE PUBLIC FUNNEL DOWN ON 2026-09-10. Every
 * visitor to /start was answered "Access denied." at step one, and all six
 * protected endpoints failed at once. It went unnoticed because a bot check that
 * rejects everybody looks exactly like a quiet day: the 403 fires before the
 * request body is read, so a rejected visitor leaves the same trace in
 * `onboarding_leads` as someone who opened the page and walked away. Nothing in
 * the data could tell them apart, and nothing still can for the days it ran.
 *
 * ⚠️ SO IT FAILS OPEN BY DEFAULT, AND THAT IS A DELIBERATE TRADE, NOT AN
 * OVERSIGHT. A bot that gets through costs one crawl. A false positive costs the
 * customer, silently, with no way to count what was lost. Set `BOTID_ENFORCE` to
 * `true` to put rejection back once classification is trustworthy — an env var
 * rather than a code change, so turning the door back on does not need a deploy.
 *
 * ⚠️ THE REAL PROTECTIONS ARE ELSEWHERE AND ARE UNTOUCHED: the per-IP daily
 * limit in the lead route, the one-website-one-account rule, the account's own
 * credit ceiling on anything behind a login. This was always the outer layer,
 * never the only one.
 *
 * Kept out of the routes so the policy is decided in one place, and so a future
 * change to it cannot land on five endpoints and miss the sixth.
 */

import { checkBotId } from "botid/server";

/** Rejection is opt-in. Read the note above before turning it on. */
const ENFORCING = process.env.BOTID_ENFORCE === "true";

/**
 * ⚠️ THE HEADER IS THE DIAGNOSTIC, AND IT IS THE REASON THIS LOGS AT ALL.
 * `x-is-human` is attached by BotID's client-side fetch patch, so:
 *
 *   MISSING  — the browser never ran the challenge. A wiring problem on our
 *              side: the path is not declared, or the client never initialised.
 *   present  — the challenge ran and Vercel judged the visitor a bot. A real
 *              verdict, and a completely different fix.
 *
 * From outside the request those two are indistinguishable, which is precisely
 * the hole we spent an outage inside. Never remove this line to tidy the logs.
 */
const sawChallengeHeader = (request) => {
  try {
    return Boolean(request?.headers?.get?.("x-is-human"));
  } catch {
    return false;
  }
};

/**
 * Whether the caller should refuse this request.
 *
 * @param {Request} request the incoming request, read only for diagnostics
 * @param {string} route a stable label for the logs, e.g. "onboarding/lead"
 * @returns {Promise<boolean>} true only when the caller should turn it away
 */
export async function isBlockedBot(request, route) {
  let verdict;
  try {
    verdict = await checkBotId();
  } catch (error) {
    /**
     * ⚠️ NEVER FATAL. checkBotId() throws outright when the OIDC token is
     * missing, and an unreachable bouncer must not take the door off its hinges.
     * An outage in bot detection is not a reason to stop selling.
     */
    console.error(`[botGate] ${route}: check failed, allowing —`, error?.message);
    return false;
  }

  if (!verdict.isBot) return false;

  console.warn(
    `[botGate] ${route}: bot verdict ${JSON.stringify({
      enforcing: ENFORCING,
      challengeHeader: sawChallengeHeader(request) ? "present" : "MISSING",
      isVerifiedBot: verdict.isVerifiedBot || false,
      verifiedBotName: verdict.verifiedBotName || null,
      bypassed: verdict.bypassed || false,
    })}`,
  );

  return ENFORCING;
}
