import { SparklesIcon } from "@heroicons/react/24/outline";

export default function CampaignsListEmpty() {
  return (
    <div className="p-6 mt-18 flex flex-col items-center justify-center text-center animate-[fadeIn_0.6s_ease-in-out]">
      <div className="animate-[bounce_2s_ease-in-out_infinite]">
        <SparklesIcon className="w-12 h-12 text-neutral-light mb-3" />
      </div>
      <p className="text-sm text-neutral-light animate-[fadeIn_0.8s_ease-in-out]">
        No campaigns yet
      </p>
      <p className="text-xs text-neutral-light/70 mt-1 animate-[fadeIn_1s_ease-in-out]">
        Create your first campaign to get started
      </p>
      <style jsx>{`
        @keyframes fadeIn {
          from {
            opacity: 0;
            transform: translateY(10px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }
      `}</style>
    </div>
  );
}
