/**
 * BotID — the invisible challenge in front of the endpoints that spend money
 * before anyone has an account.
 *
 * ⚠️ This list and the `checkBotId()` calls must stay in sync both ways. The
 * client attaches the classification headers, so:
 *   - a route that calls checkBotId() but is missing here fails every request
 *     in production, including real people's
 *   - a route listed here that never calls checkBotId() is pure decoration
 * Adding a paid public endpoint means editing both places in the same commit.
 *
 * ⚠️ Only unauthenticated spend or mail belongs here. Everything behind a login
 * is already bounded by that account's credits, and `checkBotId()` bills per
 * call for Deep Analysis ($1 per 1000).
 *
 * ⚠️ Local dev always returns isBot: false, so bot blocking cannot be tested
 * locally. Verify on a preview deployment with a fetch from a real page, not
 * curl (curl has no challenge headers and is correctly blocked).
 */

import { initBotId } from "botid/client/core";

initBotId({
  protect: [
    // The gate in front of the pre-signup analysis. One lead is one crawl.
    { path: "/api/onboarding/lead", method: "POST" },
    /**
     * The step-one read, run before the visitor clicks. One Firecrawl page for
     * someone who has only typed a domain. Bounded to one read per lead row, but
     * a bot with a fresh cookie each time would still spend money.
     */
    { path: "/api/onboarding/prefetch", method: "POST" },
    // The crawl itself: up to nine Firecrawl pages, PageSpeed and four model
    // calls. The most expensive public endpoint in the app.
    { path: "/api/onboarding/analyze", method: "POST" },
    /**
     * The free tools' submit step. `start` mails a verification link to any
     * address it is handed. `/api/tools/run` is left off because it is already
     * behind that emailed link, a stronger control.
     */
    { path: "/api/tools/*/start", method: "POST" },
    // Not spend, but it sends mail to team@blot.dev from an unauthenticated
    // page, which is a spam relay if nothing stands in front of it.
    { path: "/api/contact", method: "POST" },
    /**
     * The giveaway application form. Same reasoning as /api/contact, it writes a
     * row and mails team@blot.dev from a public page, and a giveaway form is a
     * much bigger spam target.
     */
    { path: "/api/giveaway/apply", method: "POST" },
    // The done-for-you request form on the pricing page. Writes a row and mails
    // team@blot.dev from a public page, same as /api/contact.
    { path: "/api/done-for-you", method: "POST" },
  ],
});
