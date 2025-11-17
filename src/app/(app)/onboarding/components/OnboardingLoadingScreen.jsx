/**
 * OnboardingLoadingScreen Component
 *
 * Loading screen shown while checking auth or loading state
 */

import AnimatedBlotLogo from "@/components/chat/AnimatedBlotLogo";

export default function OnboardingLoadingScreen() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-bg-light">
      <div className="text-center">
        <AnimatedBlotLogo size="large" />
        <p className="mt-4 text-neutral-dark">Loading...</p>
      </div>
    </div>
  );
}
