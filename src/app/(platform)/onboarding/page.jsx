import { redirect } from "next/navigation";

/**
 * The old onboarding, retired 2026-08-31.
 *
 * ⚠️ A REDIRECT RATHER THAN A DELETED FOLDER, ON PURPOSE. Onboarding moved to
 * /start and now finishes before the account exists, so there is nothing left
 * for this route to ask. But it was the post-signup destination for months: it
 * is in browser histories, in bookmarks, and in the tab someone left open on
 * step 6 last week. A 404 for those people is a dead end at the exact moment
 * they are trying to come back.
 *
 * ⚠️ /home IS ALWAYS SAFE TO SEND THEM TO. Every account now arrives with
 * onboarding_completed true — the claim sets it for /start signups, and
 * /auth/callback sets it for the outage fallback — so nothing on /home is
 * waiting on a flag this route used to flip.
 *
 * Delete this file once the old URL has stopped appearing in the logs.
 */
export default function OnboardingPage() {
  redirect("/home");
}
