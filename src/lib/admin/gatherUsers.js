/**
 * Everything the Users tab shows, read once per table and folded in memory.
 *
 * Only the columns the tab renders — no access tokens, no plan_data blobs. Each
 * read is paginated, since a truncated ledger reads as "this user never spent
 * anything" rather than as an error.
 */

import { rollupUsers } from "./userRollup";
import { listAuthUsers } from "./listAuthUsers";
import { fetchAllRows } from "./fetchAllRows";

export async function gatherUsers(admin) {
  const all = (table, columns) =>
    fetchAllRows(() => admin.from(table).select(columns), { label: table });

  const [
    authUsers,
    profiles,
    credits,
    businesses,
    ledger,
    conversations,
    campaignPlans,
    products,
    assets,
    integrations,
  ] = await Promise.all([
    listAuthUsers(admin),
    all(
      "user_profiles",
      "user_id, email, full_name, is_admin, onboarding_completed, onboarding_completed_at, onboarding_state"
    ),
    // user_credits is keyed by user_id, with no id column to sort on.
    fetchAllRows(
      () =>
        admin
          .from("user_credits")
          .select("user_id, plan, balance, subscription_balance, subscription_status"),
      { orderBy: "user_id", label: "user_credits" }
    ),
    all("business_profiles", "user_id, business_name, created_at"),
    all("credit_ledger", "user_id, delta, est_cost_usd"),
    // updated_at rides along so "Last active" can be read off real activity
    // rather than off a sign-in an admin visit would bump.
    all("conversations", "user_id, updated_at"),
    all("campaign_plans", "user_id"),
    all("products", "user_id"),
    all("assets", "user_id"),
    all("user_integrations", "user_id, platform, is_active, ad_account_id"),
  ]);

  return rollupUsers({
    authUsers,
    profiles,
    credits,
    businesses,
    ledger,
    conversations,
    campaignPlans,
    products,
    assets,
    integrations,
  });
}
