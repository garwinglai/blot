import { Suspense } from "react";
import OnboardingFlow from "@/components/features/onboarding/OnboardingFlow";
import { SignupConversion } from "@/components/features/analytics/MetaPixel";

export default function OnboardingPage() {
  return (
    <>
      {/* Fires CompleteRegistration once, on the ?signup=1 arrival that means a
          real account now exists. Suspense because useSearchParams needs it and
          this must never be able to block the page it sits on. */}
      <Suspense fallback={null}>
        <SignupConversion />
      </Suspense>
      <OnboardingFlow />
    </>
  );
}
