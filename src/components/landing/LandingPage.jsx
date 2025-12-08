"use client";

import { useState, useRef, useEffect } from "react";
import { useAuthRedirect } from "@/hooks/useAuthRedirect";
import LoadingSpinner from "@/components/loading/LoadingSpinner";

import TopNav from "./TopNav";
import Hero from "./Hero";
import HeroBackground from "./HeroBackground";
import { ChatDemo } from "./chat";
import Capabilities from "./Capabilities";
import CapabilitiesDivider from "./CapabilitiesDivider";
import HowItWorks from "./HowItWorks";
import FAQ from "./FAQ";
import CTA from "./CTA";
import Footer from "./Footer";
import WaitlistModal from "./WaitlistModal";

// Fold calculation: Position hero so bento grid peeks above the fold
// Hero height = 100vh - belowFoldHeight, where belowFoldHeight includes:
//   - DIVIDER_HEIGHT: The bracket divider (h-6 = 24px)
//   - CONNECTED_TO_HEIGHT: "Connected to [icons]" row (~52px)
//   - BENTO_PEEK_HEIGHT: How much bento top edge shows (design choice)
// Dynamic measurement via refs keeps this accurate if content changes.
const BENTO_PEEK_HEIGHT = 40;
const DIVIDER_HEIGHT = 24;
const CONNECTED_TO_HEIGHT = 52;
const INITIAL_BELOW_FOLD = DIVIDER_HEIGHT + CONNECTED_TO_HEIGHT + BENTO_PEEK_HEIGHT;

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

function HeroSection({ belowFoldHeight, onOpenWaitlist }) {
  return (
    <div className="relative">
      <HeroBackground />
      <div
        className="relative z-30 flex flex-col"
        style={{ minHeight: belowFoldHeight ? `calc(100vh - ${belowFoldHeight}px)` : "85vh" }}
      >
        <div className="flex-1 min-h-20" />
        <Hero onOpenWaitlist={onOpenWaitlist} />
        <ChatDemo onOpenWaitlist={onOpenWaitlist} />
        <div className="flex-[0.3] min-h-4 max-h-8 md:flex-[0.5] md:max-h-16" />
      </div>
    </div>
  );
}

function useFoldHeight(dividerRef, connectedToRef) {
  const [belowFoldHeight, setBelowFoldHeight] = useState(INITIAL_BELOW_FOLD);

  useEffect(() => {
    const updateHeight = () => {
      const dividerHeight = dividerRef.current?.offsetHeight || DIVIDER_HEIGHT;
      const connectedHeight = connectedToRef.current?.offsetHeight || CONNECTED_TO_HEIGHT;
      setBelowFoldHeight(dividerHeight + connectedHeight + BENTO_PEEK_HEIGHT);
    };

    updateHeight();
    window.addEventListener("resize", updateHeight);
    return () => window.removeEventListener("resize", updateHeight);
  }, [dividerRef, connectedToRef]);

  return belowFoldHeight;
}

export default function LandingPage() {
  const { isReady, isAuthenticated } = useAuthRedirect("/campaigns/create");
  const [isModalOpen, setIsModalOpen] = useState(false);
  const dividerRef = useRef(null);
  const connectedToRef = useRef(null);
  const belowFoldHeight = useFoldHeight(dividerRef, connectedToRef);

  const openWaitlist = () => setIsModalOpen(true);
  const closeWaitlist = () => setIsModalOpen(false);

  if (isAuthenticated) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-lg">Redirecting to campaigns...</div>
      </div>
    );
  }

  if (!isReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-paper">
        <LoadingSpinner />
      </div>
    );
  }

  return (
    <>
      <TopNav onOpenWaitlist={openWaitlist} />

      <div className="bg-paper relative">
        <PaperTexture />

        <HeroSection belowFoldHeight={belowFoldHeight} onOpenWaitlist={openWaitlist} />

        <div ref={dividerRef} className="relative z-20 bg-paper">
          <CapabilitiesDivider />
        </div>

        <Capabilities connectedToRef={connectedToRef} />
        <HowItWorks />
        <FAQ />
        <CTA onOpenWaitlist={openWaitlist} />
        <Footer />
      </div>

      <WaitlistModal isOpen={isModalOpen} onClose={closeWaitlist} />
    </>
  );
}
