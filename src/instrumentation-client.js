/**
 * BotID — the invisible challenge in front of the endpoints that spend money
 * before anyone has an account.
 *
 * ⚠️ THIS LIST AND THE `checkBotId()` CALLS MUST STAY IN SYNC, IN BOTH
 * DIRECTIONS. The client is what attaches the classification headers, so:
 *   - a route that calls checkBotId() but is missing here FAILS EVERY REQUEST
 *     in production, including real people's
 *   - a route listed here that never calls checkBotId() is pure decoration
 * Adding a paid public endpoint means editing both places in the same commit.
 *
 * ⚠️ ONLY UNAUTHENTICATED SPEND BELONGS HERE. Everything behind a login is
 * already bounded by that account's credits, and `checkBotId()` bills per call
 * for Deep Analysis ($1 per 1000). These four are the endpoints a stranger can
 * reach that cost us real money on the way through.
 *
 * ⚠️ LOCAL DEV ALWAYS RETURNS isBot: false, so nothing here changes how the app
 * behaves on localhost. It also means bot blocking CANNOT be tested locally —
 * verify on a preview deployment, with a fetch from a real page rather than
 * curl (curl has no challenge headers and is correctly blocked).
 */

import { initBotId } from "botid/client/core";

initBotId({
  protect: [
    // The gate in front of the pre-signup analysis. One lead is one crawl.
    { path: "/api/onboarding/lead", method: "POST" },
    /**
     * The step-one read, run early so it is finished before the visitor clicks.
     * One Firecrawl page, spent for someone who has typed a domain and nothing
     * else — the only endpoint here a visitor reaches without submitting a form.
     * Bounded to one read per lead row, but a bot with a fresh cookie each time
     * would still be spending our money, which is what this is for.
     */
    { path: "/api/onboarding/prefetch", method: "POST" },
    // The crawl itself: up to nine Firecrawl pages, PageSpeed and four model
    // calls. The most expensive public endpoint in the app.
    { path: "/api/onboarding/analyze", method: "POST" },
    /**
     * The free tools' submit step. NOT `/api/tools/run`, which is already behind
     * a click in an inbox somebody owns — a stronger control than this one, and
     * paying per check to re-prove it would be waste. `start` is the
     * unauthenticated half: it mails a verification link to whatever address it
     * is handed, so unprotected it sends our mail to strangers on demand.
     */
    { path: "/api/tools/*/start", method: "POST" },
    // Not spend, but it sends mail to team@blot.dev from an unauthenticated
    // page, which is a spam relay if nothing stands in front of it.
    { path: "/api/contact", method: "POST" },
    /**
     * The giveaway application form. Same reasoning as /api/contact — it writes a
     * row and mails team@blot.dev on demand from a public page — but a much
     * bigger target, because /apply is the one page on this site we will pay to
     * send strangers to, and "free $3,000" is the most scraped shape on the
     * internet. Unprotected it is a way to fill both our database and our inbox.
     */
    { path: "/api/giveaway/apply", method: "POST" },
  ],
});
