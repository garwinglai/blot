/**
 * OnboardingLoadingScreen Component
 *
 * Loading screen shown while checking auth or loading state
 */

import AnimatedLumiLogo from "@/components/chat/AnimatedLumiLogo";

export default function OnboardingLoadingScreen() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-bg-light">
      <div className="text-center">
        <AnimatedLumiLogo size="large" />
        <p className="mt-4 text-neutral-dark">Loading...</p>
      </div>
    </div>
  );
}
