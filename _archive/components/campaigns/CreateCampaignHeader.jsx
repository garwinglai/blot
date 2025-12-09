import AnimatedBlotLogo from "@/components/chat/AnimatedBlotLogo";

export default function CreateCampaignHeader({ greeting, isAnimating }) {
  return (
    <div
      className={`mb-16 animate-[fadeIn_0.6s_ease-in-out] ${
        isAnimating ? "animate-[fadeOut_0.5s_ease-in-out_forwards]" : ""
      }`}
    >
      <div className="flex items-end justify-center gap-1.5">
        {/* Pulsing Blot Logo */}
        <div className="flex-shrink-0">
          <AnimatedBlotLogo isLoading={true} className="w-[120px] h-[120px]" />
        </div>

        {/* Text content - subtitle aligned to logo bottom */}
        <div className="flex flex-col justify-end text-left">
          <h1 className="text-7xl font-bold text-bg-dark tracking-tight leading-none whitespace-nowrap mb-2">
            {greeting}
          </h1>
          <p className="text-lg text-neutral-dark/60 font-light">
            Ask Blot anything to get started.
          </p>
        </div>
      </div>

      <style jsx>{`
        @keyframes fadeIn {
          from {
            opacity: 0;
            transform: translateY(20px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }
        @keyframes fadeOut {
          from {
            opacity: 1;
          }
          to {
            opacity: 0;
          }
        }
      `}</style>
    </div>
  );
}
