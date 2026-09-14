import { Suspense } from "react";
import { cookies } from "next/headers";
import LeadFlow from "@/components/features/onboarding/LeadFlow";
import { LEAD_COOKIE } from "@/lib/onboarding/leadToken";
import { getLead, publicLead } from "@/lib/onboarding/leadStore";

export const metadata = {
  title: "See what Blot finds | Blot",
  description:
    "Give Blot your website and it reads your brand and your landing page before you create an account.",
};

/**
 * The pre-signup onboarding. A stranger's first real look at Blot working.
 *
 * ⚠️ Every "sign up" on the site lands here. useAuthGate.openSignup points at
 * this route; the account form at /signup is the last step, not the first.
 *
 * ⚠️ The lead is read here, on the server, and handed down. The cookie is
 * already on the request, so reading it here costs a cookie lookup for a new
 * visitor and one indexed query for a returning one — and it means the form (or
 * the resumed session) is in the first HTML rather than a frame later.
 *
 * ⚠️ This makes the route dynamic, which is the point, not a cost. A page whose
 * correct content depends on a cookie cannot be prerendered and be right — the
 * static version was only ever a spinner, which is why it could be static.
 *
 * ⚠️ publicLead, never the raw row. This value is serialized into the page HTML,
 * so handing over `getLead`'s result directly would print an unclaimed lead's
 * landing-page findings into the source of a page anyone can view — straight
 * through the signup wall. Same redaction the API applies, for the same reason.
 *
 * Force-dark, same as the landing page and /signup and for the same reason: this
 * is a marketing surface, so a returning user's saved platform theme must not
 * change what a stranger sees.
 */
const forceDarkScript = `document.documentElement.classList.add('dark');`;

export default async function StartPage() {
  const token = (await cookies()).get(LEAD_COOKIE)?.value || null;
  // A claimed lead belongs to an account already. Handing one back would resume
  // a stranger on a shared browser into somebody else's session.
  const row = token ? await getLead(token) : null;
  const initialLead = row && !row.claimed_by ? publicLead(row) : null;

  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: forceDarkScript }} />
      {/* LeadFlow reads `next` from the URL, which needs a boundary. */}
      <Suspense>
        <LeadFlow initialLead={initialLead} />
      </Suspense>
    </>
  );
}
