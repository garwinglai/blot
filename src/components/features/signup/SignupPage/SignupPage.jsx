"use client";

import { useEffect } from "react";
import ProofBand from "./ProofBand";
import ProofColumn from "./ProofColumn";
import SignupForm from "./SignupForm";

/**
 * Sign-up, on a page of its own.
 *
 * It is a route because a modal has an X: an overlay offers every visitor a
 * one-tap way to end the flow without deciding anything, while a page's only
 * ways out are the back button and the log-in link, both deliberate. Log-in
 * stays a modal because a returning user is mid-task and a full navigation
 * for a password field loses whatever they were doing.
 *
 * The form is first in the DOM at every width and never moves in the source.
 * Visually it is the bottom two thirds on a phone and the right column from
 * lg, both via `order`, so a screen reader and the tab key still meet the h1
 * and the email field before the pitch, and the proof half's h2 is never read
 * before the h1 it sits under.
 *
 * Two proof components, not one responsive one: ProofColumn runs three
 * columns with wide analysis tiles, ProofBand runs two, ads only, under a
 * smaller title. They differ in content, not just layout.
 *
 * The rows are `minmax(0, Nfr)` on a phone against `min-h-screen`, not a hard
 * `h-screen` split, so the page scrolls rather than clipping the legal line
 * when the form does not fit two thirds of a small phone's height.
 *
 * It fits 390x844 with nothing to spare. Re-measure
 * `document.documentElement.scrollHeight` against `innerHeight` after
 * touching the spacing in SignupForm or ProofBand.
 */
/**
 * @param {Object} props
 * @param {string|null} props.leadEmail  the address they gave at /start, read
 *   from the httpOnly lead cookie by the server component that renders this.
 *   Never travels in the URL, see lib/onboarding/leadToken.
 * @param {boolean} props.hasAnalysis    true when there is a finished read
 *   waiting behind this form, which decides which promise the subtitle makes.
 */
export default function SignupPage({ leadEmail = null, hasAnalysis = false }) {
  // Re-asserted on mount, as LandingPageV2 does: the route's inline script
  // sets dark before first paint, but a client-side navigation from the
  // platform never re-runs it.
  useEffect(() => {
    document.documentElement.classList.add("dark");
  }, []);

  return (
    <div className="grid min-h-screen grid-rows-[minmax(0,1fr)_minmax(0,2fr)] lg:h-screen lg:grid-cols-[2fr_1fr] lg:grid-rows-1 lg:overflow-hidden">
      {/* order-2 at every width: the second row on a phone, the second column
          from lg. ProofBand and ProofColumn are never both present, so
          whichever one is showing takes first place. */}
      <div className="order-2 min-h-0">
        <SignupForm initialEmail={leadEmail} hasAnalysis={hasAnalysis} />
      </div>

      <ProofBand />
      <ProofColumn />
    </div>
  );
}
