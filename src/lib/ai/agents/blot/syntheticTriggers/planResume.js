/**
 * Synthetic trigger — "Resume planning" pill action.
 *
 * Deterministic: NO LLM call. Reads the existing working_draft, computes
 * the next required field, and re-surfaces the matching intake card.
 *
 * Differences from planStart:
 *   - Does NOT apply prefills (working_draft already exists with user data)
 *   - Does NOT overwrite title
 *   - Resets detour_count to 0 so the "want to pause?" check-in clears
 *
 * Mounted at POST /api/blot/plan/resume.
 */

import { resetDetourCount } from "../stateHelpers";
import { surfaceNextIntakeCard } from "./surfaceNextCard";

export async function runPlanResumeTrigger({
  supabase,
  userId,
  conversationId,
  conversation,
}) {
  const existing = conversation?.metadata?.working_draft || null;
  if (!existing) {
    // No plan in progress — nothing to resume. Caller decides how to surface.
    return { ok: false, error: "no_active_plan" };
  }

  const workingDraft = resetDetourCount(existing);
  const result = await surfaceNextIntakeCard({
    supabase,
    userId,
    conversationId,
    conversation,
    workingDraft,
    actor: "button_plan_resume",
  });

  return { ok: true, ...result };
}
