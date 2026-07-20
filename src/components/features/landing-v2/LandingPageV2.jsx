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
import { AskQuestionModal } from "./AskQuestion";
import { WaitlistModal } from "../landing/WaitlistModal";
import { LoginModal } from "@/components/features/auth";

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
            bottom. Gradient is clipped to end with a clean line above it. */}
        <div className="relative flex flex-1 flex-col overflow-hidden">
          <div
            className="absolute inset-0 pointer-events-none"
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
          <div className="relative z-10 flex flex-1 flex-col items-center justify-center px-6">
            <HeroV2 onOpenSignup={onOpenSignup} />
          </div>
        </div>

        {/* Top border with rounded corners only — no vertical side legs. */}
        <div className="relative shrink-0 rounded-t-[2rem] border-t border-ink/15">
          <IntegrationsRibbon />
        </div>
      </div>
    </div>
  );
}

export default function LandingPageV2() {
  const [isWaitlistOpen, setIsWaitlistOpen] = useState(false);
  const [isSignInOpen, setIsSignInOpen] = useState(false);
  const [isContactOpen, setIsContactOpen] = useState(false);

  // Pricing lives in-page now: nav + FAQ links smooth-scroll to the section.
  const openPricing = () =>
    document.getElementById("pricing")?.scrollIntoView({ behavior: "smooth" });
  const openContact = () => setIsContactOpen(true);

  // Waitlist-first: hero, nav, and CTA open the waitlist modal.
  const openWaitlist = () => setIsWaitlistOpen(true);
  const closeWaitlist = () => setIsWaitlistOpen(false);

  // Footer sign-in keeps a way in for testing while the waitlist gate is up.
  const openSignIn = () => setIsSignInOpen(true);

  return (
    <>
      <TopNav
        onOpenSignup={openWaitlist}
        onOpenContact={openContact}
        onOpenPricing={openPricing}
      />

      <div className="bg-paper relative">
        <PaperTexture />

        <HeroSection onOpenSignup={openWaitlist} />

        <HowItWorksV2 />
        <TaglineV2 />
        <FAQV2
          onOpenPricing={openPricing}
          onOpenSignup={openWaitlist}
          onOpenContact={openContact}
        />
        <PricingV2 onOpenSignup={openWaitlist} />
        <Footer onSignIn={openSignIn} />
      </div>

      <WaitlistModal isOpen={isWaitlistOpen} onClose={closeWaitlist} />

      <LoginModal
        isOpen={isSignInOpen}
        onClose={() => setIsSignInOpen(false)}
        defaultSignUp={false}
      />

      <AskQuestionModal
        isOpen={isContactOpen}
        onClose={() => setIsContactOpen(false)}
      />

      <BackToTop />
      <CookieBanner />
    </>
  );
}
