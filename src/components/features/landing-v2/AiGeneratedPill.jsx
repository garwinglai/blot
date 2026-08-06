import { SparklesIcon } from "@heroicons/react/24/solid";

// Truth-in-advertising label for the ad art on this page: every creative shown
// came out of Blot. It sits above the strip it labels rather than on top of a
// slide, so it stays put while the images move.
export default function AiGeneratedPill({ className = "" }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full bg-coal px-2 py-0.5 text-[10px] font-medium text-cream ${className}`}
    >
      <SparklesIcon className="h-2.5 w-2.5" />
      AI generated
    </span>
  );
}
