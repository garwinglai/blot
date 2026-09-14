import { redirect } from "next/navigation";

/**
 * Onboarding now happens at /start, before the account exists, so this route
 * has nothing left to ask. It stays as a redirect rather than a 404 because
 * this URL is still in browser histories and bookmarks.
 *
 * ⚠️ /home is always safe to send them to: every account arrives with
 * onboarding_completed true (the /start claim sets it, and /auth/callback
 * sets it for the outage fallback), so nothing on /home waits on a flag
 * this route would otherwise need to flip.
 *
 * Delete this file once the old URL has stopped appearing in the logs.
 */
export default function OnboardingPage() {
  redirect("/home");
}
