/**
 * Who counts as an admin. Deliberately dependency-free so it can be imported
 * from middleware (edge runtime), a server component, and an API route alike —
 * three gates that must never disagree about who gets in.
 */

const ADMIN_DOMAIN = "@blot.dev";

/**
 * Suffix test on the full domain, so a lookalike like `x@blot.dev.evil.com`
 * is rejected.
 */
export const isAdminEmail = (email) =>
  typeof email === "string" && email.toLowerCase().trim().endsWith(ADMIN_DOMAIN);
