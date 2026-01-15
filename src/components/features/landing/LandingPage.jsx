"use client";

import { useState } from "react";

import { TopNav } from "./TopNav";
import { Hero, HeroBackground } from "./Hero";
import { ChatDemo } from "./ChatDemo";
import { Capabilities, CapabilitiesDivider } from "./Capabilities";
import { HowItWorks } from "./HowItWorks";
import { PoweredBy } from "./PoweredBy";
import { Tagline } from "./Tagline";
import { FAQ } from "./FAQ";
import { CTA } from "./CTA";
import { Footer } from "./Footer";
import { WaitlistModal } from "./WaitlistModal";
import { CookieBanner } from "./CookieBanner";
import { LoginModal } from "@/components/features/auth";

// Fold calculation: Position hero so bento grid peeks above the fold
// 116px = DIVIDER (24px) + CONNECTED_TO (52px) + BENTO_PEEK (40px)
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
        <Hero onOpenWaitlist={onOpenWaitlist} />
        <ChatDemo onOpenWaitlist={onOpenWaitlist} />
        <div className="flex-[0.3] min-h-4 max-h-8 md:flex-[0.5] md:max-h-16" />
      </div>
    </div>
  );
}

export default function LandingPage() {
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
        </div>

        <Capabilities />
        <Tagline />
        <PoweredBy />
        <FAQ />
        <HowItWorks />
        <CTA onOpenWaitlist={openWaitlist} />
        <Footer onOpenLogin={openLogin} />
      </div>

      <WaitlistModal isOpen={isWaitlistOpen} onClose={closeWaitlist} />
      <LoginModal isOpen={isLoginOpen} onClose={closeLogin} />
      <CookieBanner />
    </>
  );
}
