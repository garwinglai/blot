import ShimmerBlock from "./ShimmerBlock";

const LABELS = ["Energy", "Formality", "Personality", "Presence", "Expression"];

export default function VoiceSkeleton() {
  return (
    <div className="border-t border-silver/30 pt-6">
      <h3 className="text-sm font-medium text-ink mb-3">Your Voice</h3>
      <div className="space-y-4">
        {LABELS.map((label) => (
          <div key={label} className="space-y-2">
            <span className="text-xs uppercase tracking-wider text-slate/60">{label}</span>
            <div className="relative flex items-center">
              <div className="absolute top-1/2 -translate-y-1/2 h-px bg-silver left-[calc(100%/6)] right-[calc(100%/6)]" />
              <div className="relative grid grid-cols-3 gap-4 w-full">
                {[0, 1, 2].map((i) => (
                  <ShimmerBlock key={i} className="h-8 rounded-none" />
                ))}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
