import { Suspense } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SignupPage } from "@/components/features/signup";
import { LEAD_COOKIE } from "@/lib/onboarding/leadToken";
import { getLead } from "@/lib/onboarding/leadStore";

export const metadata = {
  title: "Start for free | Blot",
  description: "Create your Blot account and see what Blot found on your site.",
};

// Same force-dark script the landing page runs, and for the same reason: this is
// a marketing surface, so a returning user's saved platform theme must not change
// what a stranger sees. See app/page.jsx for the full note.
const forceDarkScript = `document.documentElement.classList.add('dark');`;

/**
 * ⚠️ THIS IS THE LAST STEP NOW, NOT THE FIRST. Most people arriving here have
 * already given Blot an address and watched it read their site, and the form has
 * to know that: it prefills the email they typed at /start and promises the
 * recommendations they are already looking at rather than an audit they have
 * just watched us finish.
 *
 * ⚠️ THE LEAD IS READ SERVER-SIDE, FROM THE httpOnly COOKIE. Never a query
 * parameter. A token in a URL lands in browser history, in the Referer header on
 * every outbound click, and in the access logs of anything in between — and this
 * one grants read access to somebody's email address and paid-for analysis.
 *
 * ⚠️ YOU CANNOT GET HERE WITHOUT A LEAD ANY MORE. /start is the onboarding, and
 * an account created without one arrives with no website, no brand read and no
 * survey — which used to be fine because /onboarding asked for all of it
 * afterwards, and is not fine now that it does not. A visitor with no cookie is
 * sent to /start to do the part that comes first.
 *
 * ⚠️ `?fallback=1` IS THE ONE WAY PAST, AND IT IS NOT A HOLE. LeadFlow sets it
 * when the lead store answers 5xx: if the row cannot be written then /start
 * cannot run, and bouncing someone back to a route that is down is a loop with
 * no exit. The worst a stranger does by typing it is reach the plain account
 * form, which is exactly what this page was a week ago. 4xx deliberately does
 * NOT set it — a rejected email is about what they typed, and belongs at /start.
 */
export default async function Signup({ searchParams }) {
  const token = (await cookies()).get(LEAD_COOKIE)?.value || null;
  const lead = token ? await getLead(token) : null;
  // Claimed leads are somebody's account already: prefilling from one would
  // hand a shared browser the previous person's address.
  const usable = lead && !lead.claimed_by ? lead : null;

  /**
   * ⚠️ A REFUSAL FROM /auth/callback IS THE SECOND WAY PAST, AND IT HAS TO BE.
   * The callback returns a refused sign-in to the page it came from, which can
   * be this one — and by then the reader has no lead cookie if they arrived
   * through `fallback=1` in the first place. Without this the bounce lands on
   * the redirect above and the message never reaches anybody: they are silently
   * returned to /start with no idea why.
   *
   * ⚠️ ANY error, NOT JUST `account_exists`. This page carries the log-in modal
   * now, so both directions can land here: a sign-up refused because the address
   * already has an account, and a log-in refused because it does not. SignupForm
   * draws the notice for the first and opens the modal for the rest.
   *
   * It is not a hole for the same reason `fallback=1` is not: the worst a
   * stranger does by typing it is reach the plain account form.
   */
  const params = await searchParams;
  const bouncedBack = typeof params?.error === "string" && params.error.length > 0;
  if (!usable && params?.fallback !== "1" && !bouncedBack) {
    const next = typeof params?.next === "string" ? params.next : null;
    redirect(next ? `/start?next=${encodeURIComponent(next)}` : "/start");
  }

  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: forceDarkScript }} />
      {/* SignupForm reads `next` from the URL, which needs a boundary. */}
      <Suspense>
        <SignupPage
          leadEmail={usable?.email || null}
          hasAnalysis={Boolean(usable?.brand || usable?.audit)}
        />
      </Suspense>
    </>
  );
}
