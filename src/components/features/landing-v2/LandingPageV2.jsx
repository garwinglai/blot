"use client";

import { useEffect, useState } from "react";

import { TopNav } from "../landing/TopNav";
import { Footer } from "../landing/Footer";

import { HeroV2 } from "./Hero";
import { IntegrationsRibbon } from "./IntegrationsRibbon";
import { ForOwners } from "./ForOwners";
import { Showcase } from "./Showcase";
import { Gallery } from "./Gallery";
import { AgencyLevel } from "./AgencyLevel";
import { FAQV2 } from "./FAQ";
import { PricingV2 } from "./Pricing";
import { BackToTop } from "./BackToTop";
import { AskQuestionModal } from "./AskQuestion";
import { LoginModal } from "@/components/features/auth";
import { useAuthGate } from "@/hooks";

function PaperTexture() {
  return (
    // ⚠️ soft-light, not overlay: on a #0b0a0e ground, `overlay` lightens
    // whatever is under it, so the grain reads as grey haze laid over the page
    // instead of texture. soft-light leaves dark ground dark and only
    // modulates it.
    //
    // 0.05 opacity: grain is far more visible against near-black than
    // near-white, so this is the level where it is felt rather than seen,
    // which is all it was ever for.
    <div
      className="absolute inset-0 pointer-events-none opacity-[0.05] z-10"
      style={{
        backgroundImage: "url(/textures/grain.svg)",
        backgroundRepeat: "repeat",
        backgroundSize: "200px 200px",
        mixBlendMode: "soft-light",
      }}
    />
  );
}

function HeroSection({ onOpenSignup }) {
  return (
    // ⚠️ Padding is symmetric (pt-24/pb matching) from lg up, since the nav is
    // fixed and takes no layout height: an asymmetric pt/pb pushes justify-center's
    // midpoint off 50vh by the difference, which reads as off-centre by less
    // than the eye can name.
    //
    // Only from lg: below it the hero stacks taller than the screen, so
    // nothing is being centred.
    //
    // ⚠️ id="hero" is TopNav's observed target: its CTA stays out of the bar
    // until this element has fully left the viewport. Renaming it silently
    // strands the nav button in its hidden state.
    <div
      id="hero"
      className="relative flex min-h-svh flex-col px-6 pt-24 pb-8 md:pb-10"
    >
      {/* Aurora glow. Its clip box is the whole fold, not the hero content box:
          the hard bottom edge is the design, landing exactly on the logo
          band's border so the glow runs straight into it.

          inset-x-6 cancels the hero's px-6 so the clip box is the full width,
          then max-w-6xl keeps the glow itself the width of the hero column.
          Content stays outside this box and unclipped. */}
      <div className="pointer-events-none absolute inset-x-6 inset-y-0 overflow-hidden">
        <div className="relative mx-auto h-full w-full max-w-6xl">
          <div
            className="absolute inset-0"
            style={{
              // Brand aurora glow: plum core for depth, grape carries the
              // visible band, apricot adds warmth before fading out.
              // ⚠️ Tuned for a dark ground: on near-black, a wash of colour
              // added toward a light stop just reads as a grey film. A
              // saturated core that falls away fast reads as light coming from
              // somewhere instead of paint lying on the surface, and the fade
              // ends by 78% so it doesn't turn into haze at the boundary.
              background:
                "radial-gradient(ellipse 84% 80% at 50% 118%, rgba(157,127,212,0.62) 0%, rgba(157,127,212,0.34) 28%, rgba(187,168,207,0.20) 46%, rgba(244,167,152,0.13) 62%, rgba(244,167,152,0.05) 71%, transparent 78%)",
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

// The logo strip, on its own band under the hero fold: the fold's one extra
// slot below the chatbox goes to the ad strip instead, since the ads are
// Blot's own output and the logos are other companies'.
//
// Geometry matches the hero: px-6 outside, max-w-6xl inside, so the border
// lines up with the hero content above it.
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

/**
 * Holds the marketing page dark across a client-side navigation.
 *
 * page.jsx adds `.dark` before first paint, which covers every direct load. It
 * does not cover arriving here from inside the app: an inline script does not
 * re-run on a React navigation, and a user who set the platform to light has had
 * `.dark` removed from <html> by ThemeProvider. Without this they would land on
 * a half-lit marketing page.
 *
 * ⚠️ It puts back what it found. Navigating on to the platform must not leave
 * this page's forced dark behind on someone who chose light, so the cleanup
 * restores the class to whatever state it was in on mount rather than simply
 * removing it.
 */
function useForceDark() {
  useEffect(() => {
    const root = document.documentElement;
    const wasDark = root.classList.contains("dark");
    root.classList.add("dark");
    return () => {
      if (!wasDark) root.classList.remove("dark");
    };
  }, []);
}

export default function LandingPageV2() {
  useForceDark();

  // Sign-up CTAs navigate to /signup. A bounce back from the platform, or a
  // `login=1` arriving from the sign-up page, opens the sign-in modal instead,
  // explains itself, and carries the page the user was after. See useAuthGate.
  const {
    isOpen: isSignupOpen,
    openSignup,
    openLogin,
    close: closeSignup,
    authError,
    next,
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
        onOpenLogin={openLogin}
        onOpenContact={openContact}
        onOpenPricing={openPricing}
      />

      <div className="bg-paper relative">
        <PaperTexture />

        <HeroSection onOpenSignup={openSignup} />
        <IntegrationsSection />

        {/* Who this is for, then three of them saying it worked. First thing
            under the logo strip, because the fold now makes a claim ("agency
            level") that a reader has no reason to accept, and the fastest way to
            earn it is to let them recognise themselves and then hear from
            someone in the same spot. */}
        <ForOwners />

        {/* The demonstration. It sits above the trust section on purpose: show
            the thing working before arguing about how it was built. Its
            two-column header ("You do the work" / "Blot does the work") is
            the section that says the reader is still driving. */}
        <Showcase />

        {/* The output goes directly under the workspace, before any argument
            about how it was built, since "the ads look like AI made them" is
            the objection this reader arrives with and a moving interface alone
            doesn't answer it.

            It also carries the service half of the avatar, which nothing else
            on this page does visually — half these readers run a lead-gen
            business and assume an ads tool means ecommerce. A barber, a
            dentist and an HVAC crew in the strip say otherwise without a word
            of copy. */}
        <Gallery />

        {/* Then, and only then, how it was built. */}
        <AgencyLevel />

        {/* FAQ before pricing: an objection answered and then followed by the
            price reads as a reason to buy, where a price followed by
            objections reads as a list of doubts. */}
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
      />

      <AskQuestionModal
        isOpen={isContactOpen}
        onClose={() => setIsContactOpen(false)}
      />

      <BackToTop />
    </>
  );
}
