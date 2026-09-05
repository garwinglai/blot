/**
 * Everything the /admin/credits ("Usage") screen shows: one row per account with
 * its credit balances AND its trial clock, plus the recent manual adjustments.
 *
 * Server-only. Lives here rather than in the page so the route file stays a thin
 * wrapper, matching gatherLeads.js.
 */

import { createAdminClient } from "@/services/database/admin";
import { normalizeEmail } from "@/lib/tools/freeToolStore";
import { trialState } from "@/lib/billing/trial";

/**
 * Every auth user, keyed by id.
 *
 * ⚠️ PAGINATED ON PURPOSE. listUsers defaults to 50 per page and returns the
 * first page silently — the same shape of truncation as the PostgREST 1000-row
 * cap, and just as invisible. At today's headcount one page covers it, which is
 * exactly why an unpaginated version would survive review and then quietly start
 * hiding accounts.
 *
 * One listUsers beats the per-row getUserById this page used to do: it costs a
 * fixed number of calls instead of one per unidentified user, and it carries
 * `created_at`, which the trial clock needs as its fallback start date.
 */
async function fetchAuthUsers(admin) {
  const byId = new Map();
  for (let page = 1; page <= 40; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    const users = data?.users || [];
    for (const u of users) byId.set(u.id, u);
    if (error || users.length < 200) break;
  }
  return byId;
}

/**
 * Trial rows keyed by normalized email.
 *
 * ⚠️ THE KEY IS THE NORMALIZED EMAIL AND THE LOOKUP MUST NORMALIZE TOO. The
 * table stores "you@gmail.com" for an account that signed up as "You+tag@
 * googlemail.com"; matching on the raw address would show that person a fresh
 * 7-day trial while the gate reads their real, older row.
 */
async function fetchTrialGrants(admin) {
  const { data } = await admin
    .from("trial_grants")
    .select("email_normalized, trial_started_at, trial_extra_days");
  const byEmail = new Map();
  for (const row of data || []) byEmail.set(row.email_normalized, row);
  return byEmail;
}

export async function gatherUsage() {
  const admin = createAdminClient();

  const [{ data: rows }, { data: profiles }, { data: businesses }, authById, trialByEmail] =
    await Promise.all([
      admin
        .from("user_credits")
        .select(
          "user_id, plan, balance, subscription_balance, subscription_status, auto_spend_purchased, created_at",
        )
        .order("created_at", { ascending: false }),
      admin.from("user_profiles").select("user_id, email"),
      admin.from("business_profiles").select("user_id, business_name, created_at"),
      fetchAuthUsers(admin),
      fetchTrialGrants(admin),
    ]);

  const profileByUser = {};
  for (const p of profiles || []) profileByUser[p.user_id] = p;

  // Business name, not a person's name: user_profiles has no name fields we
  // populate. A user can have several businesses, so show the one they
  // onboarded with.
  const businessByUser = {};
  for (const b of businesses || []) {
    if (!b.business_name) continue;
    const seen = businessByUser[b.user_id];
    if (!seen || new Date(b.created_at) < new Date(seen.created_at)) businessByUser[b.user_id] = b;
  }

  const users = (rows || []).map((row) => {
    const authUser = authById.get(row.user_id);
    // A brand-new signup can have a credits row before their profile row lands,
    // so the auth record backstops the email — the newest users are exactly the
    // ones we're most likely to be comping, and an unidentifiable uuid is no use.
    const email = profileByUser[row.user_id]?.email || authUser?.email || null;

    const grant = email ? trialByEmail.get(normalizeEmail(email)) : null;
    // Mirrors getTrialRecord exactly, fallback included. If these two ever
    // disagree the screen shows a countdown the gate does not enforce.
    const trial = trialState({
      startedAt: grant?.trial_started_at || authUser?.created_at || null,
      extraDays: grant?.trial_extra_days || 0,
      plan: row.plan,
      subscriptionStatus: row.subscription_status,
    });

    return {
      userId: row.user_id,
      email: email || "—",
      name: businessByUser[row.user_id]?.business_name || null,
      plan: row.plan,
      subscriptionStatus: row.subscription_status,
      purchased: row.balance || 0,
      planCredits: row.subscription_balance || 0,
      // Mirrors purchased_held_back() in SQL. When true, credits added here sit
      // in the account but can't be spent until the user turns auto-spend on.
      heldBack:
        !row.auto_spend_purchased &&
        row.plan !== "free" &&
        ["active", "canceling"].includes(row.subscription_status),
      trial: {
        onTrial: trial.onTrial,
        expired: trial.expired,
        daysLeft: trial.daysLeft,
        extraDays: trial.extraDays,
        trialDays: trial.trialDays,
        // Sent so the adjust panel can preview a new days-left through the same
        // trialDaysLeft() the gate uses, instead of re-deriving the arithmetic.
        // Matters for an already-expired trial, where "+5 days" usually does NOT
        // mean "5 days left" — they may be two weeks past the end.
        startedAt: grant?.trial_started_at || authUser?.created_at || null,
      },
      createdAt: row.created_at,
    };
  });

  // Recent manual grants, so the same screen answers "did that already go through".
  const { data: grants } = await admin
    .from("credit_ledger")
    .select("user_id, delta, metadata, created_at")
    .eq("reason", "grant_admin")
    .order("created_at", { ascending: false })
    .limit(25);

  const recent = (grants || []).map((g) => ({
    email: profileByUser[g.user_id]?.email || g.user_id,
    delta: g.delta,
    note: g.metadata?.note || null,
    grantedBy: g.metadata?.granted_by || null,
    createdAt: g.created_at,
  }));

  return { users, recent };
}
