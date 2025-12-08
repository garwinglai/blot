"use client";

import { useState, useRef, useEffect } from "react";
import { useAuthRedirect } from "../hooks/useAuthRedirect";
import LoadingSpinner from "@/components/loading/LoadingSpinner";
import {
  TopNav,
  Hero,
  HeroBackground,
  ChatDemo,
  Capabilities,
  CapabilitiesDivider,
  HowItWorks,
  CTA,
  Footer,
  WaitlistModal,
} from "@/components/landing";

// Heights for fold calculation - these are measured values for initial render
const BENTO_PEEK_HEIGHT = 40; // px - just enough to see the top of bento cards
const DIVIDER_HEIGHT = 24; // px - height of the bracket divider (h-6)
const CONNECTED_TO_HEIGHT = 52; // px - height of Connected to ribbon + pt-2 + mb-8

// Initial calculated height to prevent layout shift on load
const INITIAL_BELOW_FOLD = DIVIDER_HEIGHT + CONNECTED_TO_HEIGHT + BENTO_PEEK_HEIGHT;

export default function Home() {
  const { isReady, isAuthenticated } = useAuthRedirect("/campaigns/create");
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [belowFoldHeight, setBelowFoldHeight] = useState(INITIAL_BELOW_FOLD);
  const dividerRef = useRef(null);
  const connectedToRef = useRef(null);

  // Measure the content below the fold (divider + connected to ribbon + bento peek)
  useEffect(() => {
    const updateHeight = () => {
      const dividerHeight = dividerRef.current?.offsetHeight || DIVIDER_HEIGHT;
      const connectedHeight = connectedToRef.current?.offsetHeight || CONNECTED_TO_HEIGHT;
      const totalBelowFold = dividerHeight + connectedHeight + BENTO_PEEK_HEIGHT;
      setBelowFoldHeight(totalBelowFold);
    };

    // Run immediately, then on resize
    updateHeight();
    window.addEventListener("resize", updateHeight);
    return () => window.removeEventListener("resize", updateHeight);
  }, []);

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
      <TopNav onOpenWaitlist={() => setIsModalOpen(true)} />

      <div className="bg-paper relative">
        {/* Paper grain texture for entire page */}
        <div
          className="absolute inset-0 pointer-events-none opacity-[0.15] z-10"
          style={{
            backgroundImage: "url(/textures/grain.svg)",
            backgroundRepeat: "repeat",
            backgroundSize: "200px 200px",
            mixBlendMode: "overlay",
          }}
        />
        {/* Hero section with gradient background - height calculated to show just bento peek at fold */}
        <div className="relative">
          <HeroBackground />
          <div
            className="relative z-30 flex flex-col"
            style={{ minHeight: belowFoldHeight ? `calc(100vh - ${belowFoldHeight}px)` : '85vh' }}
          >
            {/* Top spacer - equal flex with bottom spacer for centering early access */}
            <div className="flex-1" />
            <Hero onOpenWaitlist={() => setIsModalOpen(true)} />
            <ChatDemo onOpenWaitlist={() => setIsModalOpen(true)} />
            {/* Bottom spacer - smaller on mobile, slightly larger on desktop */}
            <div className="flex-[0.3] min-h-4 max-h-8 md:flex-[0.5] md:max-h-16" />
          </div>
        </div>

        {/* Divider sits on paper, covering gradient edge */}
        <div ref={dividerRef} className="relative z-20 bg-paper">
          <CapabilitiesDivider />
        </div>

        {/* Below the fold - solid paper background */}
        <Capabilities connectedToRef={connectedToRef} />
        <HowItWorks />
        <CTA onOpenWaitlist={() => setIsModalOpen(true)} />
        <Footer />
      </div>

      <WaitlistModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
      />
    </>
  );
}
