/**
 * Shared gate for the cron routes. Middleware skips everything under `/api/`,
 * so this is the only thing standing in front of jobs that grant credits, push
 * budget changes, and sync every user's metrics.
 *
 * The reason this isn't just an inline string compare: with `CRON_SECRET` unset,
 * `header !== \`Bearer ${process.env.CRON_SECRET}\`` compares against the literal
 * "Bearer undefined", so anyone sending that header would be let straight in. A
 * missing secret has to fail CLOSED, not turn into a guessable password.
 */

/**
 * @returns {boolean} true when the request carries the configured cron secret.
 */
export function isAuthorizedCron(request) {
  const secret = process.env.CRON_SECRET;
  // No secret configured — refuse everything rather than accept "Bearer undefined".
  if (!secret) {
    console.error("[cronAuth] CRON_SECRET is not set — refusing all cron requests");
    return false;
  }
  return request.headers.get("authorization") === `Bearer ${secret}`;
}
