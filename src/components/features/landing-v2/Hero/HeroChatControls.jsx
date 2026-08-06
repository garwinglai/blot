import { ArrowUpIcon } from "@heroicons/react/24/solid";
import { SparklesIcon, ChevronDownIcon } from "@heroicons/react/24/outline";

// The composer's bottom row: @ and # triggers, model picker, send. Spans, not
// buttons — the whole demo card is one control, so nothing nests inside it.
export default function HeroChatControls({ sending }) {
  return (
    <div className="mt-4 flex items-center justify-between gap-2">
      <div className="flex items-center gap-2">
        <span className="rounded-lg border border-slate/40 px-2 py-1 text-xs font-medium nav-glow-text">
          @
        </span>
        <span className="rounded-lg border border-slate/40 px-2 py-1 text-xs font-medium nav-glow-text">
          #
        </span>
      </div>

      <div className="flex items-center gap-2">
        <span className="flex items-center gap-1.5 px-2.5 py-1.5 text-sm text-slate/70">
          <SparklesIcon className="h-4 w-4 text-slate/60" />
          <span className="text-cream/90">AI Models</span>
          <ChevronDownIcon className="h-3.5 w-3.5" />
        </span>
        <span
          className={`flex h-10 w-10 items-center justify-center rounded-full bg-paper text-ink transition-transform duration-200 ${
            sending ? "scale-90 opacity-70" : ""
          }`}
        >
          <ArrowUpIcon className="h-5 w-5" />
        </span>
      </div>
    </div>
  );
}
