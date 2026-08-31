"use client";

import { useEffect } from "react";
import ProofBand from "./ProofBand";
import ProofColumn from "./ProofColumn";
import SignupForm from "./SignupForm";

/**
 * Sign-up, on a page of its own.
 *
 * ⚠️ IT IS A ROUTE BECAUSE A MODAL HAS AN X. Sign-up used to open over the
 * landing page, and an overlay offers every visitor a one-tap way to end the
 * flow without deciding anything. A page has no dismiss control: the ways out
 * are the back button and the log-in link, both of which are deliberate.
 *
 * ⚠️ LOG-IN STAYS A MODAL, and the asymmetry is the point. A returning user is
 * mid-task — they clicked something, or got bounced by a dead session — and a
 * full navigation for a password field loses whatever they were doing. Someone
 * signing up is not mid-anything; the page IS their task.
 *
 * ⚠️ THE FORM IS FIRST IN THE DOM AT EVERY WIDTH AND NEVER MOVES IN THE SOURCE.
 * Visually it is the BOTTOM two thirds on a phone and the RIGHT column from lg,
 * and both of those are `order`, not source order. Flexbox and grid `order`
 * repaint the boxes without touching the accessibility tree, so a screen reader
 * and the tab key still meet the h1 and the email field before the pitch —
 * which is also what keeps the headings in order, since the proof half's title
 * is an h2 and it would otherwise be read before the h1 it sits under.
 *
 * ⚠️ TWO PROOF COMPONENTS, NOT ONE RESPONSIVE ONE. ProofColumn runs three
 * columns with wide analysis tiles; ProofBand runs two, ads only, under a
 * smaller title. They differ in content, not just in layout, so one component
 * branching on a breakpoint would be two components sharing a name.
 *
 * The rows are `minmax(0, Nfr)` on a phone against `min-h-screen`, not a hard
 * `h-screen` split: two thirds of a small phone is about 445px and the form is
 * taller than that, so a rigid split would clip the legal line off the bottom.
 * This holds the 1/3 : 2/3 proportion whenever the form fits and lets the page
 * scroll when it does not.
 *
 * ⚠️ IT FITS 390x844 WITH NOTHING TO SPARE (844/844 measured). One more line in
 * either half pushes the last row of stats under the fold. Re-measure
 * `document.documentElement.scrollHeight` against `innerHeight` after touching
 * the spacing in SignupForm or ProofBand.
 */
/**
 * @param {Object} props
 * @param {string|null} props.leadEmail  the address they gave at /start, read
 *   from the httpOnly lead cookie by the SERVER component that renders this.
 *   ⚠️ It never travels in the URL — see lib/onboarding/leadToken.
 * @param {boolean} props.hasAnalysis    true when there is a finished read
 *   waiting behind this form, which decides which promise the subtitle makes.
 */
export default function SignupPage({ leadEmail = null, hasAnalysis = false }) {
  // ⚠️ Re-asserted on mount, exactly as LandingPageV2 does it. The route's
  // inline script sets dark before first paint, but a client-side navigation
  // from the platform never re-runs it — so a user who set the platform to
  // light would arrive here on a half-light page.
  useEffect(() => {
    document.documentElement.classList.add("dark");
  }, []);

  return (
    <div className="grid min-h-screen grid-rows-[minmax(0,1fr)_minmax(0,2fr)] lg:h-screen lg:grid-cols-[2fr_1fr] lg:grid-rows-1 lg:overflow-hidden">
      {/* order-2 at EVERY width: the second row on a phone, the second column
          from lg. ProofBand and ProofColumn both keep the default order and are
          never both present, so whichever one is showing takes first place. */}
      <div className="order-2 min-h-0">
        <SignupForm initialEmail={leadEmail} hasAnalysis={hasAnalysis} />
      </div>

      <ProofBand />
      <ProofColumn />
    </div>
  );
}
