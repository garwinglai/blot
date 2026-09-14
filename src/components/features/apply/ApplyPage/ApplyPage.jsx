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
 * ⚠️ No TopNav, deliberately: a nav bar offers a visitor five other places to
 * go, and the entire job of this page is one form. It keeps a wordmark in the
 * corner, so a stranger arriving from an ad can answer "who is asking me for
 * my phone number".
 *
 * ⚠️ The footer stays. Privacy Policy, Terms and Your Privacy Choices must be
 * reachable from every page, and a form collecting names and phone numbers is
 * the last page that should be missing them.
 *
 * ⚠️ The order is the argument: offer, then the catch, then who it is for,
 * then the form, then the objections. The catch sits second on purpose, before
 * this reader can start assuming the worst about a free $3,000.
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
