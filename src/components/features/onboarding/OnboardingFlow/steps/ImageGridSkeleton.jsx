import ImportProgressBar from "./ReviewSkeleton/ImportProgressBar";
import ShimmerBlock from "./ReviewSkeleton/ShimmerBlock";

export default function ImageGridSkeleton({ progress = [] }) {
  return (
    <div>
      <ImportProgressBar progress={progress} />
      <div className="mt-6 mb-3 flex items-center justify-between">
        <span className="text-xs text-slate">0 of — selected</span>
        <span className="text-xs text-slate/40">Select all</span>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="rounded-lg border-2 border-silver/40 overflow-hidden">
            <ShimmerBlock className="aspect-square rounded-none" />
            <div className="p-2">
              <ShimmerBlock className="h-3 w-14 rounded" />
            </div>
          </div>
        ))}
      </div>
      <div className="w-full mt-4 px-4 py-3 bg-plum/30 text-white/50 rounded-lg font-medium text-center">
        Skip
      </div>
    </div>
  );
}
