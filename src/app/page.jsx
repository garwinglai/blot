"use client";

import { useAuthRedirect } from "../hooks/useAuthRedirect";
import LoadingSpinner from "@/components/loading/LoadingSpinner";
import LandingBackground from "@/components/landing/LandingBackground";
import LandingNav from "@/components/nav/LandingNav";
import Hero from "@/components/landing/Hero";
import HowItWorks from "@/components/landing/HowItWorks";
import IntegrationRibbon from "@/components/landing/IntegrationRibbon";
import LandingFooter from "@/components/landing/LandingFooter";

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
    return <LoadingSpinner />;
  }

  return (
    <div className="min-h-screen bg-bg-light relative overflow-hidden">
      <LandingBackground />
      <LandingNav />
      <Hero />
      <HowItWorks />
      <IntegrationRibbon />
      <LandingFooter />
    </div>
  );
}
