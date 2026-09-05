"use client";

import { useEffect } from "react";
import { Footer } from "@/components/features/landing/Footer";
import ApplyHeader from "./ApplyHeader";
import ApplyHero from "./ApplyHero";
import ApplyTrade from "./ApplyTrade";
import ApplyRequirements from "./ApplyRequirements";
import ApplyForm from "./ApplyForm";
import ApplyFaq from "./ApplyFaq";

/**
 * /apply — the ad spend giveaway.
 *
 * ⚠️ IT DELIBERATELY DOES NOT WEAR TopNav, and that is the one structural
 * difference between this and every other marketing page. A nav bar offers a
 * visitor five other places to go, and the entire job of this page is one form.
 * What it keeps is a wordmark in the corner, which is what a stranger arriving
 * from an ad needs to answer "who is asking me for my phone number".
 *
 * ⚠️ THE FOOTER STAYS, THOUGH. Privacy Policy, Terms and Your Privacy Choices are
 * required to be reachable from every page (see Footer), and a form collecting
 * names and phone numbers is the last page on the site that should be missing
 * them.
 *
 * ⚠️ THE ORDER IS THE ARGUMENT: offer, then the catch, then who it is for, then
 * the form, then the objections. The catch sits SECOND on purpose. This reader
 * already runs their own ads and has filled in enough lead magnets to assume the
 * worst about a free $3,000, and the fastest way to lose them is to make them
 * scroll past a form to find out what we want in return.
 */
export default function ApplyPage() {
  // Re-asserted on mount, exactly as LandingPageV2 and SignupPage do it. The
  // route's inline script sets dark before first paint, but a client-side
  // navigation from the platform never re-runs it, so a user who set the platform
  // to light would otherwise arrive here on a half-light page.
  useEffect(() => {
    document.documentElement.classList.add("dark");
  }, []);

  return (
    <div className="min-h-screen bg-paper">
      <ApplyHeader />

      {/* One column, one width, all the way down. The form is the page, and a
          section that breaks the measure reads as a different page around it. */}
      <main className="mx-auto w-full max-w-2xl px-6 pb-24">
        <ApplyHero />
        <ApplyTrade />
        <ApplyRequirements />
        <ApplyForm />
        <ApplyFaq />
      </main>

      <Footer />
    </div>
  );
}
