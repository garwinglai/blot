"use client";

import { Analytics } from "@vercel/analytics/react";
import { SpeedInsights } from "@vercel/speed-insights/next";
import { useAuthRedirect } from "../hooks/useAuthRedirect";
import LoadingSpinner from "@/components/loading/LoadingSpinner";
import LandingBackground from "@/components/landing/LandingBackground";
import Hero from "@/components/landing/Hero";
import IntegrationRibbon from "@/components/landing/IntegrationRibbon";
import Image from "next/image";

export default function Home() {
  const { isReady, isAuthenticated } = useAuthRedirect("/campaigns/create");

  if (isAuthenticated) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-lg">Redirecting to campaigns...</div>
      </div>
    );
  }

  if (!isReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-bg-light">
        <LoadingSpinner />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-bg-light relative overflow-hidden">
      {/* Top bar with logo */}
      <div className="fixed top-0 left-0 right-0 z-50 px-12 py-2" style={{ backgroundColor: '#2A2A2E' }}>
        <Image
          src="/logo/Blot_LogoAndWordmark.png"
          alt="Blot"
          width={140}
          height={45}
          priority
          className="h-10 w-auto"
        />
      </div>

      <LandingBackground />
      <Hero />
      <IntegrationRibbon />
      <Analytics />
      <SpeedInsights />
    </div>
  );
}
