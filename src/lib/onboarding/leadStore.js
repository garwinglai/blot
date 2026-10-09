/**
 * leadStore — the ONE place `onboarding_leads` is read from and written to.
 *
 * The table has RLS on with zero policies, so it is unreachable except with the
 * secret key. That makes this module the entire access-control surface for
 * pre-signup onboarding: if a caller can get a row out of here, the check that
 * they were allowed to happened here or it did not happen at all.
 *
 * ⚠️ EVERY LOOKUP IS BY TOKEN, WITH ONE BOUNDED EXCEPTION. There is no
 * getLeadById, no listLeads, no findByEmail. A route holds a cookie and gets
 * that one row; nothing in the product enumerates leads. The exception is
 * findResumableLead below, which needs BOTH the email and the website to match —
 * read the warning on it before widening it, because a lookup on either one
 * alone is a way to read a stranger's row.
 *
 * ⚠️ THE ADMIN FUNNEL READS THIS TABLE DIRECTLY, AND THAT IS DELIBERATELY NOT
 * HERE. lib/admin/gatherLeads.js enumerates every row behind the admin session
 * guard, the same way gatherUsers.js already reads user_profiles. Keeping it out
 * of this module is what lets the rule above stay absolute: nothing a VISITOR
 * can reach enumerates leads, so there is no list function here for a public
 * route to reach for by mistake.
 *
 * ⚠️ THE ANALYSIS IS WITHHELD UNTIL THE ROW IS CLAIMED. `publicLead` strips the
 * findings out of the audit for an unclaimed lead. That is the signup wall, and
 * it lives HERE rather than in the panel — a blur in CSS is a picture of a wall,
 * and anyone who opens devtools walks through it. The findings must never be
 * sent to a browser that has not signed up. See toPublicAudit below.
 */

import { createAdminClient } from "@/services/database/admin";
import { mintLeadToken } from "./leadToken";
import { ARRIVED } from "./leadStages";
import { hostOf } from "@/lib/utils/webUrl";

/** Columns a request is allowed to change. Everything else is server-owned. */
const WRITABLE = new Set([
  "email",
  "website_url",
  "stage",
  "identity",
  "brand",
  "audit",
  "survey",
  "transcript",
  "industry",
  "competitors",
]);

/** How long an unclaimed row lives. Matches the cookie and the migration's comment. */
const LEAD_TTL_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * How long another visitor's read of the SAME site stands in for a fresh one.
 *
 * ⚠️ THIS IS NOT A CACHE TTL, IT IS A JUDGEMENT ABOUT PAGES — the same one
 * AUDIT_REUSE_WINDOW_MS makes for signed-in owners. A landing page is not
 * rewritten daily, and paying twice inside a week to learn the same thing about
 * the same URL is money better spent elsewhere. Unclaimed rows only: a claimed
 * row belongs to somebody's account and must never be handed to a stranger who
 * happened to type the same address.
 */
const REUSE_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

function db() {
  return createAdminClient();
}

/**
 * Create a lead and hand back its token.
 *
 * The prune rides along here rather than on a cron: creating a lead is the one
 * moment we are already writing to this table, it is off the visitor's critical
 * path (fire and forget), and the tradeoff — a quiet week leaves expired rows
 * around a little longer — costs nothing. Same shape the landing-page audit list
 * route uses.
 */
export async function createLead({
  email = null,
  websiteUrl = null,
  ipHash = null,
  stage = "identify",
} = {}) {
  const token = mintLeadToken();
  const { data, error } = await db()
    .from("onboarding_leads")
    .insert({ token, email, website_url: websiteUrl, ip_hash: ipHash, stage })
    .select("*")
    .single();

  if (error) {
    console.error("[leadStore] create failed:", error.message);
    return null;
  }

  pruneExpiredLeads();
  return data;
}

export async function getLead(token) {
  if (!token) return null;
  const { data, error } = await db()
    .from("onboarding_leads")
    .select("*")
    .eq("token", token)
    .maybeSingle();

  if (error) {
    console.error("[leadStore] read failed:", error.message);
    return null;
  }
  return data || null;
}

/**
 * Patch a lead, by token.
 *
 * ⚠️ THE WHITELIST IS LOAD-BEARING. This is fed from a public request body, and
 * `claimed_by` sitting in that body would let a stranger declare a lead already
 * claimed — locking the real visitor out of the audit they just watched Blot
 * produce. Unknown keys are dropped silently rather than rejected: a client
 * sending a field we removed should keep working, not 400.
 */
export async function updateLead(token, patch = {}) {
  if (!token) return null;

  const update = { updated_at: new Date().toISOString() };
  for (const [key, value] of Object.entries(patch)) {
    if (WRITABLE.has(key)) update[key] = value;
  }
  if (Object.keys(update).length === 1) return getLead(token);

  const { data, error } = await db()
    .from("onboarding_leads")
    .update(update)
    .eq("token", token)
    .select("*")
    .maybeSingle();

  if (error) {
    console.error("[leadStore] update failed:", error.message);
    return null;
  }
  return data || null;
}

/**
 * How many analyses this origin has started recently.
 *
 * ⚠️ ANALYSES, NOT ROWS, AND SINCE `arrived` EXISTS THOSE ARE NO LONGER THE SAME
 * THING. A row is now written when somebody merely LOADS /start, so counting
 * rows would bill a visitor's quota for page views: three refreshes of a form
 * they had not filled in yet and the limit below refuses to let them start at
 * all, with a message about having started several already. `website_url IS NOT
 * NULL` is exactly the set of rows that asked for a crawl — which is the set
 * this has always counted, since every row used to be created with one.
 *
 * ⚠️ THE OTHER HALF OF THIS GUARANTEE IS IN lead/route.js. Not counting arrived
 * rows is only safe because that route re-checks the limit when it converts one
 * into a real start. Loosening either without the other opens the endpoint.
 *
 * ⚠️ BOUNDED SELECT, BECAUSE AN UNBOUNDED ONE TRUNCATES AT 1000 WITH NO ERROR.
 * Here that would silently under-count a flood back down under the limit — the
 * one input where being wrong helps an attacker. `head: true` with an exact
 * count asks Postgres for the number instead of the rows, so there is nothing to
 * truncate.
 */
export async function countRecentLeads(ipHash, windowMs) {
  if (!ipHash) return 0;
  const since = new Date(Date.now() - windowMs).toISOString();
  const { count, error } = await db()
    .from("onboarding_leads")
    .select("id", { count: "exact", head: true })
    .eq("ip_hash", ipHash)
    .not("website_url", "is", null)
    .gte("created_at", since);

  if (error) {
    console.error("[leadStore] count failed:", error.message);
    // ⚠️ FAIL CLOSED-ISH. We cannot verify the limit, so we report the caller as
    // at it. A visitor gets told to try again in a minute; the alternative is an
    // unmetered spend endpoint whenever the database is unhappy.
    return Number.MAX_SAFE_INTEGER;
  }
  return count || 0;
}

/**
 * A recent, unclaimed read of the same site — or null.
 *
 * Matched on HOST, not on the string the visitor typed. "acme.com",
 * "www.acme.com" and "https://acme.com/" are one website, and comparing them
 * literally would pay for the same crawl three times. Same looseness pageKey
 * already applies for signed-in owners, and for the same reason: a false match
 * reuses a read of a near-identical URL, a miss costs a full crawl.
 */
export async function findReusableAnalysis(websiteUrl) {
  const host = hostOf(websiteUrl);
  if (!host) return null;

  const since = new Date(Date.now() - REUSE_WINDOW_MS).toISOString();
  const { data, error } = await db()
    .from("onboarding_leads")
    // ⚠️ `competitors` IS SELECTED SO THE REUSE BRANCH CAN HAND IT OVER. Without
    // it the caller sees undefined, decides the cached row has no competitors,
    // and pays for a fresh search on every reuse — which is the opposite of
    // what this function is for.
    .select("website_url, identity, brand, audit, competitors, created_at")
    .is("claimed_by", null)
    .not("brand", "is", null)
    .gte("created_at", since)
    .order("created_at", { ascending: false })
    .limit(50);

  if (error || !Array.isArray(data)) return null;
  return data.find((row) => hostOf(row.website_url) === host) || null;
}

/**
 * The lead this person abandoned, so they can pick it up on a new device.
 *
 * ⚠️ BOTH THE EMAIL AND THE WEBSITE MUST MATCH, AND THAT IS A PRIVACY BOUND, NOT
 * A CONVENIENCE. This is the only lookup in the file that is not by token, so it
 * is the only one where a stranger could aim at somebody else's row. On email
 * alone, typing a known address would hand over that business's survey answers —
 * what they spend on ads, who runs them — and confirm they had started signing
 * up. Requiring the website too means an attacker must already know both facts
 * about the target, and someone who genuinely abandoned the flow types both
 * anyway, so the bound costs the real user nothing.
 *
 * ⚠️ UNCLAIMED ONLY. A claimed row belongs to an account, and handing it back on
 * an email match would be handing over a customer's data to whoever typed their
 * address.
 *
 * ⚠️ IT IS STILL A TRADE. Someone who knows a target's work email AND their
 * domain — a colleague, a competitor — can see that they started, and read their
 * survey answers. The brand and page analysis are reads of public pages, so
 * those leak nothing new. Judged worth it for a flow whose whole point is not
 * making people repeat work; revisit if the survey ever collects anything
 * sharper. An emailed resume link would remove the trade entirely.
 */
export async function findResumableLead(email, websiteUrl) {
  const normalizedEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
  const host = hostOf(websiteUrl);
  if (!normalizedEmail || !host) return null;

  const { data, error } = await db()
    .from("onboarding_leads")
    .select("*")
    .eq("email", normalizedEmail)
    .is("claimed_by", null)
    .order("created_at", { ascending: false })
    .limit(20);

  if (error || !Array.isArray(data)) return null;
  // Host comparison in JS for the same reason findReusableAnalysis does it: the
  // www/bare/trailing-slash variants are one website and SQL equality is not.
  return data.find((row) => hostOf(row.website_url) === host) || null;
}

/**
 * The token of the /start run a brand-new account most likely just finished,
 * found by its email rather than by its cookie.
 *
 * ⚠️ FOR ONE CASE: THE CONFIRMATION LINK OPENED SOMEWHERE ELSE. Email signup
 * asks the visitor to confirm their address, and plenty open that email on a
 * phone or another browser, where the lead cookie does not exist. The claim
 * found no lead, the account arrived empty with no brand kit, survey or
 * tutorial, and the drawer had just promised "Your report and brand kit are
 * saved. They will be waiting when you get back."
 *
 * ⚠️ ONLY A NEW ACCOUNT WITH A PROVEN ADDRESS ASKS. The callback calls this once
 * Supabase has confirmed the email (link or Google), and only for an account
 * created by that same request. Anyone can type an address into /start, so the
 * worst case is a new owner receiving a read of a site somebody else typed for
 * them. claimLeadForUser still refuses any account that already has a business.
 *
 * Bounded to finished runs (`done` or `signup`) from the last 14 days, newest
 * first.
 */
const EMAIL_CLAIM_WINDOW_MS = 14 * 24 * 60 * 60 * 1000;

export async function findLeadTokenByEmail(email) {
  const normalizedEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
  if (!normalizedEmail) return null;

  const { data, error } = await db()
    .from("onboarding_leads")
    .select("token")
    .eq("email", normalizedEmail)
    .is("claimed_by", null)
    .in("stage", ["done", "signup"])
    .gte("created_at", new Date(Date.now() - EMAIL_CLAIM_WINDOW_MS).toISOString())
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    console.error("[leadStore] email lookup failed:", error.message);
    return null;
  }
  return data?.token || null;
}

/**
 * Stamp the row as claimed. Returns null when it was ALREADY claimed.
 *
 * ⚠️ THE `is("claimed_by", null)` FILTER IS THE IDEMPOTENCY, and it has to be in
 * the query rather than in a read-then-write. Both callers can fire at once — an
 * OAuth callback and a page load racing on the same token — and a check in JS
 * between two round trips is exactly the window where both see "unclaimed" and
 * both write a brand kit. Postgres decides, once.
 */
export async function markClaimed(token, userId) {
  if (!token || !userId) return null;
  const { data, error } = await db()
    .from("onboarding_leads")
    .update({ claimed_by: userId, claimed_at: new Date().toISOString() })
    .eq("token", token)
    .is("claimed_by", null)
    .select("*")
    .maybeSingle();

  if (error) {
    console.error("[leadStore] claim failed:", error.message);
    return null;
  }
  return data || null;
}

/** Best effort, never throws, never awaited by a request. */
export function pruneExpiredLeads() {
  const cutoff = new Date(Date.now() - LEAD_TTL_MS).toISOString();
  db()
    .from("onboarding_leads")
    .delete()
    .is("claimed_by", null)
    .lt("created_at", cutoff)
    .then(({ error }) => {
      if (error) console.warn("[leadStore] prune failed:", error.message);
    });
}

/**
 * The audit as a browser is allowed to see it before signup.
 *
 * ⚠️ THIS FUNCTION IS THE SIGNUP WALL. Everything above the line is the read the
 * visitor was promised for their email address: what Blot took the page to be,
 * its verdict, Google's speed number, whose scripts it loads, and what the page
 * already does right. `findings` is what they get for finishing signup, so it
 * does not travel — not blurred, not truncated, not present.
 *
 * The counts DO travel. "4 important, 1 critical" is honest about how much is
 * behind the wall without being any of it, and a wall with no shape behind it
 * reads as a bluff.
 */
export function toPublicAudit(audit, { claimed = false } = {}) {
  if (!audit || typeof audit !== "object") return null;
  if (claimed) return audit;

  const findings = Array.isArray(audit.findings) ? audit.findings : [];
  const counts = findings.reduce((acc, f) => {
    const key = typeof f?.severity === "string" ? f.severity.toLowerCase() : "minor";
    acc[key] = (acc[key] || 0) + 1;
    return acc;
  }, {});

  const { findings: _dropped, ...rest } = audit;
  return { ...rest, findings: [], locked_finding_counts: counts, locked_findings: findings.length };
}

/**
 * The brand read as a browser is allowed to see it before signup.
 *
 * ⚠️ THIS FUNCTION IS THE BRAND KIT'S SIGNUP WALL (owner call 2026-10-08).
 * Business (name, description, industry, audience) and Brand (logo, colours,
 * fonts) are free. Business Context (selling points, voice, positioning) is
 * what signing up buys, so it does not travel. It is an ALLOW list on purpose:
 * a field added to the brand read later stays behind the wall until someone
 * decides it belongs in front of it.
 *
 * The COUNTS travel, for the same reason the finding counts do: "4 selling
 * points" is honest about what is behind the wall without being any of it, and
 * the analysis checklist reads them to say what was found.
 *
 * The claim reads the raw row, never this, so nothing is lost at signup.
 */
const PUBLIC_ANALYSIS_KEYS = [
  "business_name", "business_description", "industry", "target_audience",
  "colors", "detected_fonts",
];

const lengthOf = (v) => (Array.isArray(v) ? v.length : 0);

export function toPublicBrand(brand, { claimed = false } = {}) {
  if (!brand || typeof brand !== "object") return null;
  if (claimed) return brand;

  const analysis = brand.analysis || {};
  const feedstock = brand.feedstock || {};
  return {
    website_url: brand.website_url || null,
    logo_url: brand.logo_url || null,
    pages_read: brand.pages_read || 0,
    analysis: Object.fromEntries(
      PUBLIC_ANALYSIS_KEYS.filter((k) => k in analysis).map((k) => [k, analysis[k]]),
    ),
    locked: {
      value_props: lengthOf(analysis.value_props),
      voice_examples: lengthOf(feedstock.brand_voice_examples),
      positioning: Boolean(feedstock.positioning_notes),
    },
  };
}

/**
 * The competitor research as a browser is allowed to see it before signup.
 *
 * ⚠️ THE SAME WALL AS toPublicAudit, FOR THE SAME REASON, IN THE SAME PLACE. The
 * brands and their ads are free: they are public Ad Library entries that anyone
 * could look up, and showing them is what proves Blot actually went and looked.
 * `winners` is the part Blot wrote — what the longest-running ads have in common
 * and what this business should do about it — and that is the work being paid
 * for with a signup. It does not travel: not blurred, not truncated, not
 * present.
 *
 * ⚠️ `snapshot` TRAVELS AND `winners` DOES NOT, AND THE LINE BETWEEN THEM IS
 * OBSERVATION VERSUS INSTRUCTION. The snapshot says what these competitors are
 * doing, read off ads the visitor can go and check themselves — it is the only
 * demonstration on the whole page that Blot has judgment rather than an API key,
 * and holding it back would wall the one thing that earns the signup. `winners`
 * says what THIS business should do about it, which is the work being bought.
 * Moving a field across that line is a product decision, not a refactor.
 *
 * The COUNT travels, for the same reason the finding counts do. "3 patterns" is
 * honest about how much is behind the wall without being any of it.
 */
/**
 * ⚠️ `libraries` AND `discarded` NEVER TRAVEL, CLAIMED OR NOT, AND NEITHER IS A
 * WALL. `libraries` is the ads a rival runs that the report does NOT show,
 * carried so storeResearchRun can write their launch dates as rows.
 * `discarded` is up to a hundred advertisers the run rejected, carried so their
 * reasons can be stored — it is diagnostic exhaust, and shipping a stranger the
 * names of seventy pages Blot threw away is both a payload nobody reads and a
 * look inside the machine that helps no one. Nothing in a browser renders
 * either. The claim reads the raw lead row rather than this, so stripping here
 * costs the writer nothing.
 */
export function toPublicCompetitors(competitors, { claimed = false } = {}) {
  if (!competitors || typeof competitors !== "object") return null;

  const { libraries: _internal, discarded: _diagnostic, ...visible } = competitors;
  if (claimed) return visible;

  const winners = Array.isArray(visible.winners) ? visible.winners : [];
  const { winners: _dropped, ...rest } = visible;
  return { ...rest, winners: [], locked_winners: winners.length };
}

/**
 * The lead as a browser is allowed to see it.
 *
 * `token` and `ip_hash` never leave the server — the first because the cookie
 * already carries it and a copy in a JSON body is a copy in the page source, the
 * second because it is ours for counting and nobody else's business.
 */
export function publicLead(row) {
  if (!row) return null;
  const claimed = Boolean(row.claimed_by);
  return {
    email: row.email,
    websiteUrl: row.website_url,
    stage: row.stage,
    identity: row.identity,
    brand: toPublicBrand(row.brand, { claimed }),
    audit: toPublicAudit(row.audit, { claimed }),
    competitors: toPublicCompetitors(row.competitors, { claimed }),
    survey: row.survey,
    transcript: row.transcript,
    industry: row.industry,
    claimed,
    createdAt: row.created_at,
  };
}
