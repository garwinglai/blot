/**
 * OnboardingHeader Component
 *
 * Header with title and progress indicator
 */

import { TOTAL_ONBOARDING_STEPS } from "../constants";

export default function OnboardingHeader({ currentStep }) {
  return (
    <>
      <div className="flex items-end justify-center gap-5 mb-4">
        <div className="text-right flex flex-col">
          <h1 className="text-3xl font-bold text-bg-dark leading-tight">
            Welcome to Blot
          </h1>
          <p className="text-neutral-dark leading-tight">
            Let&apos;s get to know your business
          </p>
        </div>

        {/* Progress Circles */}
        <div className="inline-flex items-center gap-2 pl-5 pr-9 py-3 border-[6px] border-bg-dark rounded-2xl rounded-bl-none mb-1">
          {Array.from({ length: TOTAL_ONBOARDING_STEPS }).map((_, index) => (
            <div
              key={index}
              className={`w-5 h-5 rounded-full transition-all duration-300 ${
                index < currentStep
                  ? "bg-primary scale-110"
                  : index === currentStep
                  ? "bg-primary animate-pulse-scale"
                  : "bg-neutral-light/50"
              }`}
            />
          ))}
        </div>
      </div>

      <style jsx>{`
        @keyframes pulse-scale {
          0%, 100% {
            transform: scale(1);
          }
          50% {
            transform: scale(1.2);
          }
        }
        .animate-pulse-scale {
          animation: pulse-scale 2s cubic-bezier(0.4, 0, 0.6, 1) infinite;
        }
      `}</style>
    </>
  );
}
