"use client";

import { useAuthRedirect } from "../hooks/useAuthRedirect";
import LoadingSpinner from "@/components/loading/LoadingSpinner";
import LandingBackground from "@/components/landing/LandingBackground";
import LandingNav from "@/components/nav/LandingNav";
import Hero from "@/components/landing/Hero";
import HowItWorks from "@/components/landing/HowItWorks";
import IntegrationRibbon from "@/components/landing/IntegrationRibbon";
import WhyBlot from "@/components/landing/WhyBlot";
import Security from "@/components/landing/Security";
import LandingCTA from "@/components/landing/LandingCTA";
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

      {/* Side by side sections */}
      <section className="py-24 px-6 relative z-10">
        <div className="max-w-7xl mx-auto flex gap-12">
          <WhyBlot />
          <Security />
        </div>
      </section>

      <LandingCTA />
      <LandingFooter />
    </div>
  );
}
