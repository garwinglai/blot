/**
 * Everything the Onboarding tab shows, read once per table and folded in memory.
 *
 * ⚠️ This is the only place `onboarding_leads` is enumerated, and it must stay
 * out of lib/onboarding/leadStore.js. That module is what a visitor's request
 * reaches, and its rule (every lookup is by token) stops one person reading
 * another's row. A list function there would be one import away from a public
 * route. Here it sits behind the admin layout's session guard.
 *
 * The big JSONB columns (`brand`, `audit`, `competitors`, `transcript`) are not
 * selected. They are megabytes across the table and this page renders none of
 * them. `identity` and `industry` come along because reachedStage needs them.
 */

import { fetchAllRows } from "./fetchAllRows";
import { rollupLeadFunnel } from "./leadFunnel";

export async function gatherLeads(admin) {
  const [leads, profiles] = await Promise.all([
    fetchAllRows(
      () =>
        admin
          .from("onboarding_leads")
          .select(
            "id, email, website_url, stage, identity, industry, claimed_by, claimed_at, created_at, updated_at"
          ),
      { label: "onboarding_leads" }
    ),
    fetchAllRows(
      () =>
        admin
          .from("user_profiles")
          .select(
            "user_id, email, created_at, updated_at, onboarding_completed, onboarding_completed_at, onboarding_state"
          ),
      { orderBy: "user_id", label: "user_profiles" }
    ),
  ]);

  return rollupLeadFunnel({ leads, profiles });
}
