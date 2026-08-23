"use client";

import { useState } from "react";

import { TopNav } from "../landing/TopNav";
import { Footer } from "../landing/Footer";

import { HeroV2 } from "./Hero";
import HeroWeb from "./HeroWeb";
import { IntegrationsRibbon } from "./IntegrationsRibbon";
import { BeforeAfterV2 } from "./BeforeAfter";
import { HowItWorksV2 } from "./HowItWorks";
import { TaglineV2 } from "./Tagline";
import { FAQV2 } from "./FAQ";
import { PricingV2 } from "./Pricing";
import { BackToTop } from "./BackToTop";
import { ChallengeWidget } from "./Challenge";
import { AskQuestionModal } from "./AskQuestion";
import { LoginModal } from "@/components/features/auth";
import { useAuthGate } from "@/hooks";

function PaperTexture() {
  return (
    <div
      className="absolute inset-0 pointer-events-none opacity-[0.15] z-10"
      style={{
        backgroundImage: "url(/textures/grain.svg)",
        backgroundRepeat: "repeat",
        backgroundSize: "200px 200px",
        mixBlendMode: "overlay",
      }}
    />
  );
}

function HeroSection({ onOpenSignup }) {
  return (
    // The padding is symmetric from lg up, and that is the whole of the
    // centering. The nav is fixed, so it takes no layout height and pt-24 is
    // pure manual clearance for it — which meant the content box ran from 96px
    // to 40px off the bottom and justify-center landed the hero 28px BELOW the
    // middle of the screen. Off-centre by less than the eye can name, which is
    // the worst amount to be off by. Matching pb to pt puts the midpoint back on
    // 50vh exactly.
    //
    // Only from lg, for two reasons. pt-24 stays 6rem everywhere because the
    // phone fold math in Hero.jsx measures against it by name. And below lg the
    // hero stacks taller than the screen, so nothing is being centred and a
    // bigger pb would just be paper between the chat card and the logo band.
    // id="hero" is TopNav's observed target: its CTA stays out of the bar until
    // this element has fully left the viewport. Renaming it silently strands the
    // nav button in its hidden state.
    <div
      id="hero"
      className="relative flex min-h-screen flex-col px-6 pt-24 pb-10 lg:pb-24"
    >
      {/* Aurora glow. Its clip box is the WHOLE fold, not the hero content box.
          The hard bottom edge is the design — it wants to land exactly on the
          logo band's border so the glow runs straight into it. Clipped to the
          content box it stopped pb-10 (40px) short, and once the logo band moved
          below the fold that gap became a strip of bare paper under the glow
          with no border line to explain it.

          inset-x-6 cancels the hero's px-6 so the clip box is the full width,
          then max-w-6xl keeps the glow itself the width of the hero column.
          Content stays outside this box and unclipped — the chat demo's mention
          menu floats past the card edge. */}
      {/* ⚠️ THE WEB IS FULL BLEED AND THE GLOW IS NOT, which is why they are two
          wrappers rather than one. The glow belongs to the hero COLUMN — it is
          lit from under the content and its own comment explains why it is held
          to max-w-6xl. The web belongs to the SCREEN: it was mounted inside the
          glow's box for a while and so stopped at 1152px, which on any wide
          display left the outer few hundred pixels as bare paper and made the
          texture look like a panel behind the content rather than the ground the
          page sits on.

          inset-0 with no inset-x-6, so it runs under the hero's own padding to
          the true edges. overflow-hidden is what keeps a full-bleed SVG from
          widening the document. */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <HeroWeb />
      </div>

      <div className="pointer-events-none absolute inset-x-6 inset-y-0 overflow-hidden">
        <div className="relative mx-auto h-full w-full max-w-6xl">
          <div
            className="absolute inset-0"
            style={{
              // Brand aurora glow: plum core for depth, grape carries the
              // visible band, apricot adds warmth before fading to paper.
              background:
                "radial-gradient(ellipse 84% 80% at 50% 118%, rgba(121,93,165,0.34) 0%, rgba(187,168,207,0.36) 30%, rgba(244,167,152,0.24) 52%, rgba(244,167,152,0.10) 68%, transparent 82%)",
              // Feather the left/right edges so the clip reads as a fade, not a hard cut.
              WebkitMaskImage:
                "linear-gradient(to right, transparent 0%, #000 16%, #000 84%, transparent 100%)",
              maskImage:
                "linear-gradient(to right, transparent 0%, #000 16%, #000 84%, transparent 100%)",
            }}
          />
        </div>
      </div>

      <div className="relative z-30 mx-auto flex w-full max-w-6xl flex-1 flex-col">
        <div className="relative z-10 flex flex-1 flex-col justify-center">
          <HeroV2 onOpenSignup={onOpenSignup} />
        </div>
      </div>
    </div>
  );
}

// The logo strip, on its own band under the hero. It used to be pinned to the
// bottom of the fold, which spent the most valuable rows on the page — the ones
// a reader sees before deciding to scroll — on other companies' logos. It reads
// as the first thing you find after the hero instead.
//
// Geometry matches what it had inside the hero: px-6 outside, max-w-6xl inside,
// so the border still lines up with the hero content above it.
function IntegrationsSection() {
  return (
    <div className="relative z-30 px-6">
      {/* Top border with rounded corners only — no vertical side legs. */}
      <div className="mx-auto w-full max-w-6xl rounded-t-[2rem] border-t border-ink/15">
        <IntegrationsRibbon />
      </div>
    </div>
  );
}

export default function LandingPageV2() {
  // CTAs open sign-up. A bounce back from the platform opens sign-in instead,
  // explains itself, and carries the page the user was after.
  const {
    isOpen: isSignupOpen,
    openSignup,
    close: closeSignup,
    authError,
    next,
    defaultSignUp,
  } = useAuthGate();
  const [isContactOpen, setIsContactOpen] = useState(false);

  // Pricing lives in-page now: nav + FAQ links smooth-scroll to the section.
  const openPricing = () =>
    document.getElementById("pricing")?.scrollIntoView({ behavior: "smooth" });
  const openContact = () => setIsContactOpen(true);

  return (
    <>
      <TopNav
        onOpenSignup={openSignup}
        onOpenContact={openContact}
        onOpenPricing={openPricing}
      />

      <div className="bg-paper relative">
        <PaperTexture />

        <HeroSection onOpenSignup={openSignup} />
        <IntegrationsSection />

        <BeforeAfterV2 />

        <HowItWorksV2 />
        <TaglineV2 />
        <FAQV2
          onOpenPricing={openPricing}
          onOpenSignup={openSignup}
          onOpenContact={openContact}
        />
        <PricingV2 onOpenSignup={openSignup} />
        <Footer />
      </div>

      <LoginModal
        isOpen={isSignupOpen}
        onClose={closeSignup}
        authError={authError}
        next={next}
        defaultSignUp={defaultSignUp}
      />

      <AskQuestionModal
        isOpen={isContactOpen}
        onClose={() => setIsContactOpen(false)}
      />

      <BackToTop />
      {/* On screen from the first paint, every size, and closed. The offer
          announces itself in one line of plum and opens only when someone taps
          it — an open card covers a band of the page nobody asked it to cover,
          and on a phone that band is the hero. The bar says enough to earn the
          tap; the tap is the reader's. */}
      <ChallengeWidget onOpenSignup={openSignup} />
    </>
  );
}
