/**
 * Records a testimonial and pays the credit reward exactly once.
 *
 * The grant is guarded the same way grantReferralReward guards its payout: the
 * UPDATE claims the row only `WHERE submitted_at IS NULL`, and credits are
 * granted only if that claim returned a row. A double-click, a retried request,
 * or two tabs racing can therefore never grant twice.
 *
 * The reward is NOT a function of `rating` and must never become one — an
 * incentive conditioned on a positive review is the FTC line. `rating` is
 * deliberately absent from every branch below.
 */

import { createAdminClient } from "@/services/database/admin";
import { TESTIMONIAL_REWARD } from "@/lib/billing/creditConfig";

export async function submitTestimonial({ userId, rating, body, consentPublic, triggerReason }) {
  const admin = createAdminClient();
  const now = new Date().toISOString();

  // Ensure a row exists. The prompt normally creates it on first display, but
  // a user can submit from a card rendered before that write landed.
  await admin.from("testimonials").upsert(
    { user_id: userId, first_prompted_at: now, trigger_reason: triggerReason || null },
    { onConflict: "user_id", ignoreDuplicates: true }
  );

  const { data: claimed } = await admin
    .from("testimonials")
    .update({
      rating,
      body,
      consent_public: !!consentPublic,
      incentivized: true,
      credits_granted: TESTIMONIAL_REWARD,
      submitted_at: now,
      updated_at: now,
    })
    .eq("user_id", userId)
    .is("submitted_at", null)
    .select("id");

  // Already submitted — a retry or a second tab. Not an error for the caller.
  if (!claimed || claimed.length === 0) {
    return { granted: 0, alreadySubmitted: true };
  }

  await admin.rpc("grant_credits", {
    p_user_id: userId,
    p_amount: TESTIMONIAL_REWARD,
    p_reason: "grant_review",
    p_bucket: "rollover",
    p_metadata: { testimonial_id: claimed[0].id, trigger_reason: triggerReason || null },
  });

  return { granted: TESTIMONIAL_REWARD, alreadySubmitted: false };
}

/**
 * Records a dismissal. `dismiss_count` drives the permanent stop after the
 * second one, so it is incremented from the row rather than set by the client.
 */
export async function dismissTestimonialPrompt({ userId }) {
  const admin = createAdminClient();
  const now = new Date().toISOString();

  const { data: row } = await admin
    .from("testimonials")
    .select("dismiss_count, submitted_at")
    .eq("user_id", userId)
    .maybeSingle();

  if (row?.submitted_at) return { ok: true }; // nothing to dismiss

  const { error } = await admin.from("testimonials").upsert(
    {
      user_id: userId,
      dismiss_count: (row?.dismiss_count || 0) + 1,
      last_dismissed_at: now,
      updated_at: now,
    },
    { onConflict: "user_id" }
  );

  // A swallowed failure here is the difference between "dismissed" and "asks
  // again on every page load", so it gets surfaced rather than logged quietly.
  if (error) {
    console.error("[review-prompt] dismiss failed to persist:", error.message);
    return { ok: false };
  }
  return { ok: true };
}
