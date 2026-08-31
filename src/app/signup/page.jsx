import { Suspense } from "react";
import { cookies } from "next/headers";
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
 * A direct visitor with no cookie gets the plain form and the fallback promise,
 * which is why both halves of the copy exist.
 */
export default async function Signup() {
  const token = (await cookies()).get(LEAD_COOKIE)?.value || null;
  const lead = token ? await getLead(token) : null;
  // Claimed leads are somebody's account already: prefilling from one would
  // hand a shared browser the previous person's address.
  const usable = lead && !lead.claimed_by ? lead : null;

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
