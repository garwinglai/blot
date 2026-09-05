/**
 * Everything the Onboarding tab shows, read once per table and folded in memory.
 *
 * ⚠️ THIS IS THE ONLY PLACE `onboarding_leads` IS ENUMERATED, AND IT IS
 * DELIBERATELY NOT IN lib/onboarding/leadStore.js. That module is the access
 * surface a VISITOR's request reaches, and its rule — every lookup is by token —
 * is what stops one person reading another's row. A list function living there
 * would be one import away from a public route. Here it sits behind the admin
 * layout's session guard, next to gatherUsers.js, which reads user_profiles the
 * same way for the same reason.
 *
 * ⚠️ THE BIG JSONB COLUMNS ARE NOT SELECTED. `brand`, `audit`, `competitors` and
 * `transcript` are the paid-for analysis, and they are megabytes across a real
 * table — none of which this page renders. `identity` and `industry` come along
 * because reachedStage needs them to tell how far somebody actually got.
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
