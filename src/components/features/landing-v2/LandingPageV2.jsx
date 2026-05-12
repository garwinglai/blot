"use client";

import { useState } from "react";

import { TopNav } from "../landing/TopNav";
import { HeroBackground } from "../landing/Hero";
import { Footer } from "../landing/Footer";
import { CookieBanner } from "../landing/CookieBanner";
import { CapabilitiesDivider } from "../landing/Capabilities";

import { HeroV2 } from "./Hero";
import { ChatDemoV2 } from "./ChatDemo";
import { IntegrationsRibbon } from "./IntegrationsRibbon";
import { TestimonialMarquee } from "./TestimonialMarquee";
import { CapabilitiesV2 } from "./Capabilities";
import { TaglineV2 } from "./Tagline";
import { FAQV2 } from "./FAQ";
import { HowItWorksV2 } from "./HowItWorks";
import { CTAV2 } from "./CTA";
import { WaitlistModal } from "../landing/WaitlistModal";
import { LoginModal } from "@/components/features/auth";

const BELOW_FOLD_HEIGHT = 116;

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

function HeroSection({ onOpenWaitlist }) {
  return (
    <div className="relative">
      <HeroBackground />
      <div
        className="relative z-30 flex flex-col"
        style={{ minHeight: `calc(100vh - ${BELOW_FOLD_HEIGHT}px)` }}
      >
        <div className="flex-1 min-h-20" />
        <HeroV2 />
        <ChatDemoV2 onOpenWaitlist={onOpenWaitlist} />
        <div className="flex-[0.3] min-h-4 max-h-8 md:flex-[0.5] md:max-h-16" />
      </div>
    </div>
  );
}

export default function LandingPageV2() {
  const [isWaitlistOpen, setIsWaitlistOpen] = useState(false);
  const [isLoginOpen, setIsLoginOpen] = useState(false);

  const openWaitlist = () => setIsWaitlistOpen(true);
  const closeWaitlist = () => setIsWaitlistOpen(false);
  const openLogin = () => setIsLoginOpen(true);
  const closeLogin = () => setIsLoginOpen(false);

  return (
    <>
      <TopNav onOpenWaitlist={openWaitlist} />

      <div className="bg-paper relative">
        <PaperTexture />

        <HeroSection onOpenWaitlist={openWaitlist} />

        <div className="relative z-20 bg-paper">
          <CapabilitiesDivider />
          <IntegrationsRibbon />
        </div>

        <CapabilitiesV2 />
        <TaglineV2 />
        <TestimonialMarquee />
        <HowItWorksV2 />
        <FAQV2 />
        <CTAV2 onOpenWaitlist={openWaitlist} />
        <Footer onOpenLogin={openLogin} />
      </div>

      <WaitlistModal isOpen={isWaitlistOpen} onClose={closeWaitlist} />
      <LoginModal isOpen={isLoginOpen} onClose={closeLogin} />
      <CookieBanner />
    </>
  );
}
