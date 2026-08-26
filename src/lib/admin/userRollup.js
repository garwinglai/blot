/**
 * One row per account, merged from every table that knows something about a
 * user. Pure, so the shape it produces can be tested without a database.
 *
 * Keyed on the auth record, not on user_profiles: a signup whose profile row
 * never landed is precisely the one worth seeing, and keying on profiles would
 * hide it.
 */

import { describeOnboarding } from "./onboardingPhase";
import {
  countBy,
  indexBy,
  firstBusinessByUser,
  creditTotals,
  activeMetaByUser,
  lastActivityByUser,
} from "./userAggregates";

export function rollupUsers({
  authUsers = [],
  profiles = [],
  credits = [],
  businesses = [],
  ledger = [],
  conversations = [],
  campaignPlans = [],
  products = [],
  assets = [],
  integrations = [],
}) {
  const profileBy = indexBy(profiles);
  const creditBy = indexBy(credits);
  const businessBy = firstBusinessByUser(businesses);
  const totals = creditTotals(ledger);
  const convoCount = countBy(conversations);
  const lastActive = lastActivityByUser(conversations);
  const planCount = countBy(campaignPlans);
  const productCount = countBy(products);
  const assetCount = countBy(assets);

  const metaBy = activeMetaByUser(integrations);

  return authUsers
    .map((au) => {
      const profile = profileBy[au.id] || null;
      const credit = creditBy[au.id] || null;
      const t = totals[au.id] || { spent: 0, granted: 0, costUsd: 0, events: 0 };

      return {
        userId: au.id,
        // The auth record is the only email that always exists.
        email: au.email || profile?.email || "—",
        // What they typed in onboarding wins; the Google name is the fallback,
        // and for accounts that predate the name step it is all there is.
        name: profile?.full_name || au.full_name || null,
        business: businessBy[au.id]?.business_name || null,
        provider: au.provider || null,
        providers: au.providers || [],
        isAdmin: Boolean(profile?.is_admin),
        createdAt: au.created_at,
        lastSignInAt: au.last_sign_in_at || null,
        // What the tab actually shows. See lastActivityByUser for why the
        // sign-in timestamp above can't be trusted to answer this.
        lastActiveAt: lastActive[au.id] || null,
        // A signup with no profile row can't have onboarded, and describing it
        // off `null` is what makes that read as "Never started" rather than
        // silently as step 1.
        hasProfile: Boolean(profile),
        onboarding: describeOnboarding(profile),
        plan: credit?.plan || "free",
        subscriptionStatus: credit?.subscription_status || null,
        purchased: credit?.balance || 0,
        planCredits: credit?.subscription_balance || 0,
        creditsSpent: t.spent,
        creditsGranted: t.granted,
        costUsd: t.costUsd,
        metaConnected: Boolean(metaBy[au.id]),
        metaAccount: metaBy[au.id]?.ad_account_id || null,
        counts: {
          conversations: convoCount[au.id] || 0,
          campaigns: planCount[au.id] || 0,
          products: productCount[au.id] || 0,
          assets: assetCount[au.id] || 0,
        },
      };
    })
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
}
