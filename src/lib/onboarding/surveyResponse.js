/*
 * Writes the onboarding survey to survey_responses, the copy that outlives the
 * account. user_profiles keeps its own copies, but both sit on the user's row
 * and go with it on delete — see 20260809_create_survey_responses.sql.
 *
 * Written with the secret key, not the caller's session: users have no policy on
 * this table, so they can neither edit nor delete their own answers.
 */
import { createAdminClient } from "@/services/database/admin";

/**
 * Row payload for survey_responses, or null when nothing is answered yet.
 *
 * Only answered questions are included, same rule as surveyColumns — PostgREST
 * updates only the columns it is sent, so a later save can never blank an
 * earlier answer. Null means the caller skips the write entirely, which matters
 * because /api/onboarding/state fires on every onboarding step, not just the
 * three survey ones.
 */
export function surveyResponseRow(survey) {
  if (!survey || typeof survey !== "object") return null;

  const row = {};

  if (survey.acquisitionSource) {
    row.acquisition_source = survey.acquisitionSource;
    // Clear the free text when the source is not 'other'. This table is what
    // gets read later, and a stale "a podcast" sitting next to source 'x' would
    // read as a contradiction with no way to tell which one is current.
    row.acquisition_source_other =
      survey.acquisitionSource === "other" ? survey.acquisitionSourceOther || null : null;
  }
  if (survey.adsManagedBy) row.ads_managed_by = survey.adsManagedBy;
  if (survey.monthlyAdBudget) row.monthly_ad_budget = survey.monthlyAdBudget;

  return Object.keys(row).length ? row : null;
}

/**
 * Upsert the answers keyed on user_id. Never throws — a failure here must not
 * cost the user their onboarding progress, so it logs and returns.
 */
export async function recordSurveyResponse(user, survey) {
  const row = surveyResponseRow(survey);
  if (!row || !user?.id) return;

  try {
    const admin = createAdminClient();
    const { error } = await admin.from("survey_responses").upsert(
      {
        user_id: user.id,
        // Re-snapshotted on every save so the address stays current while the
        // account lives. After it is deleted this is frozen, which is the point.
        email: user.email ?? null,
        signed_up_at: user.created_at ?? null,
        ...row,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id" }
    );
    if (error) console.error("[survey_responses] write failed:", error.message);
  } catch (e) {
    console.error("[survey_responses] write failed:", e.message);
  }
}
