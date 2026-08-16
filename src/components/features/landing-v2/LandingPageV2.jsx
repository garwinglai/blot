"use client";

import { useState } from "react";

import { TopNav } from "../landing/TopNav";
import { Footer } from "../landing/Footer";
import { CookieBanner } from "../landing/CookieBanner";

import { HeroV2 } from "./Hero";
import { IntegrationsRibbon } from "./IntegrationsRibbon";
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
    <div className="relative flex min-h-screen flex-col px-6 pt-24 pb-10">
      <div className="relative z-30 mx-auto flex w-full max-w-6xl flex-1 flex-col">
        {/* Hero: grows to fill the viewport so the logo strip drops to the
            bottom. The gradient is clipped inside its own box so it ends with a
            clean line above the ribbon, while hero content stays unclipped —
            the chat demo's mention menu floats past the card edge. */}
        <div className="relative flex flex-1 flex-col">
          <div className="pointer-events-none absolute inset-0 overflow-hidden">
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
          <div className="relative z-10 flex flex-1 flex-col justify-center">
            <HeroV2 onOpenSignup={onOpenSignup} />
          </div>
        </div>

        {/* Top border with rounded corners only — no vertical side legs.
            mt-12 on mobile: the hero content is taller than the viewport there,
            so flex-1 has no slack left to give and the chat card's bottom edge
            lands exactly on this border. On desktop the slack does the work. */}
        <div className="relative mt-12 shrink-0 rounded-t-[2rem] border-t border-ink/15 md:mt-0">
          <IntegrationsRibbon />
        </div>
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
      {/* Open on arrival on desktop, where it sits in the empty column beside
          the hero: this is the offer that gets someone to sign up, so it says
          what it is instead of asking for a click first. A phone has no empty
          column, so there it waits out the first screen and arrives as the bar
          — the fold is the headline, the CTA and the ads, and nothing else. */}
      <ChallengeWidget
        onOpenSignup={openSignup}
        defaultExpanded
        dodgeCookieBanner
        deferOnMobile
      />
      <CookieBanner />
    </>
  );
}
